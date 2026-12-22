import { createConnector } from "@wagmi/core";
import { Effect, Stream } from "effect";
import type { Chain } from "viem";

import { isWalletRejection } from "../../../wallet-cancellation.ts";
import type {
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import { WalletSigningError } from "../../../wallet-errors.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { toWagmiAccount } from "../../wagmi-seam.ts";
import { cardano } from "../configured-chains.ts";
import {
  requireOwnerAccount,
  signedPayloadResult,
  signFailure,
  transactionUnavailable,
} from "../transaction-signing.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { makeWagmiConnectorEvents } from "../wagmi-connector-events.ts";
import { asWidgetConnector, type WalletSigner } from "../wallet-signer.ts";
import {
  configMeta,
  connectedStorageKey,
  type ExtraProps,
  type StorageItem,
} from "./cardano-connector-meta.ts";
import {
  type Cip30Api,
  connectCardanoWallet,
  injectedCardanoWallets,
  isCardanoAccountChange,
  isCardanoWalletEnabled,
  isCardanoWalletInjected,
  signCardanoTransaction,
  usedAddress,
} from "./cip30.ts";
// Wallet logos from the wallets' Chrome Web Store listings, bundled because
// the store's image CDN rate-limits hotlinked requests.
import eternlIcon from "./icons/eternl.png";
import laceIcon from "./icons/lace.png";
import typhonIcon from "./icons/typhon.png";
import vesprIcon from "./icons/vespr.png";
import yoroiIcon from "./icons/yoroi.png";

type CardanoWallet = Readonly<{
  id: string;
  name: string;
  iconUrl: string;
  installUrl?: string;
}>;

/**
 * Well-known CIP-30 extension wallets, offered before any is installed.
 * Ids are their `window.cardano` keys.
 */
const catalogue: ReadonlyArray<CardanoWallet> = [
  {
    id: "eternl",
    name: "Eternl",
    iconUrl: eternlIcon,
    installUrl:
      "https://chromewebstore.google.com/detail/eternl/kmhcihpebfmpgmihbkipmjlmmioameka",
  },
  {
    id: "lace",
    name: "Lace",
    iconUrl: laceIcon,
    installUrl:
      "https://chromewebstore.google.com/detail/lace/gafhhkghbfjjkeiendhlofajokpaflmk",
  },
  {
    id: "yoroi",
    name: "Yoroi",
    iconUrl: yoroiIcon,
    installUrl:
      "https://chromewebstore.google.com/detail/secondfi-yoroi/ffnbelfdoeiohenkjibnmadjiehjhajb",
  },
  {
    id: "typhoncip30",
    name: "Typhon",
    iconUrl: typhonIcon,
    installUrl:
      "https://chromewebstore.google.com/detail/typhon-wallet/kfdniefadaanbjodldohaedphafoffoh",
  },
  {
    id: "vespr",
    name: "VESPR",
    iconUrl: vesprIcon,
    installUrl:
      "https://chromewebstore.google.com/detail/vespr-wallet/bedogdpgdnifilpgeianmmdabklhfkcn",
  },
];

const createCardanoConnector = ({
  wallet,
  walletDetailsParams,
  runWalletEffect,
}: {
  wallet: CardanoWallet;
  walletDetailsParams: WalletDetailsParams;
  runWalletEffect: RunWalletEffect;
}) =>
  createConnector<unknown, ExtraProps, StorageItem>((config) => {
    let connectedApi: Cip30Api | null = null;
    const storageKey = connectedStorageKey(wallet.id);
    const events = makeWagmiConnectorEvents(config.emitter);

    /** Moves the connection from `previous` to the wallet's current account. */
    const followAccount = (previous: Cip30Api) =>
      connectCardanoWallet(wallet.id).pipe(
        Effect.mapBoth({
          onSuccess: ({ api, address }) => {
            // The user may have disconnected or connected again meanwhile.
            if (connectedApi === previous) {
              connectedApi = api;
              events.onAccountsChanged([address]);
            }
            return address;
          },
          onFailure: signFailure(
            "transaction",
            (cause) =>
              new WalletSigningError({ cause, operation: "transaction" })
          ),
        })
      );

    const signTransaction: WalletSigner["signTransaction"] = ({
      owner,
      tx,
    }) => {
      const api = connectedApi;
      if (!api) return Effect.fail(transactionUnavailable(wallet.id));
      return signedPayloadResult(signCardanoTransaction(api, tx)).pipe(
        Effect.catchIf(isCardanoAccountChange, (error) =>
          followAccount(api).pipe(
            Effect.flatMap((address) =>
              requireOwnerAccount("transaction", owner, address)
            ),
            // Back on the owner's account: Retry signs with the new API.
            Effect.andThen(Effect.fail(error))
          )
        )
      );
    };

    return {
      ...walletDetailsParams,
      id: wallet.id,
      name: wallet.name,
      type: configMeta.type,
      ...asWidgetConnector({
        signer: { signTransaction },
        // CIP-30 wallets send no events: `signTx` reports an account change.
        releaseListeners: () => {},
      }),
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        const { api, address } = await runWalletEffect(
          connectCardanoWallet(wallet.id)
        ).catch(async (error: unknown) => {
          // Lace asks a page it no longer allows, which must happen only once.
          if (args?.isReconnecting && isWalletRejection(error))
            await config.storage?.removeItem(storageKey);
          throw error;
        });
        connectedApi = api;

        await config.storage?.setItem(storageKey, true);

        return wagmiConnectResult(
          args?.withCapabilities,
          [address],
          cardano.id
        );
      },
      disconnect: async () => {
        await config.storage?.removeItem(storageKey);
        connectedApi = null;
      },
      getAccounts: async () => {
        if (!connectedApi) throw new Error("No wallet connected");

        const address = await runWalletEffect(usedAddress(connectedApi));
        return [toWagmiAccount(address)];
      },
      switchChain: async () => cardano,
      getChainId: async () => cardano.id,
      isAuthorized: async () =>
        Boolean(await config.storage?.getItem(storageKey)) &&
        (await runWalletEffect(isCardanoWalletEnabled(wallet.id))),
      ...events,
      getProvider: async () => ({}),
      $filteredChains: Stream.succeed<Chain[]>([cardano]),
    };
  });

export const getCardanoConnectors = ({
  runWalletEffect,
}: {
  readonly runWalletEffect: RunWalletEffect;
}): WalletList[number] => {
  const detected = injectedCardanoWallets().map((wallet): CardanoWallet => {
    const installUrl = catalogue.find(({ id }) => id === wallet.id)?.installUrl;
    return {
      id: wallet.id,
      name: wallet.name,
      iconUrl: wallet.icon,
      ...(installUrl === undefined ? {} : { installUrl }),
    };
  });
  const listed = [
    ...detected,
    ...catalogue.filter(
      ({ id }) => !detected.some((wallet) => wallet.id === id)
    ),
  ];

  return {
    groupName: "Cardano",
    wallets: listed.map((wallet) => () => ({
      id: wallet.id,
      name: wallet.name,
      iconUrl: wallet.iconUrl,
      iconBackground: "#fff",
      availability: {
        _tag: "Injected",
        detect: Effect.sync(() => isCardanoWalletInjected(wallet.id)),
        ...(wallet.installUrl === undefined
          ? {}
          : { installUrl: wallet.installUrl }),
      },
      chainGroup: {
        id: "cardano",
        title: "Cardano",
        iconUrl: getWalletNetworkLogo("cardano"),
      },
      createConnector: (walletDetailsParams) =>
        createCardanoConnector({
          wallet,
          walletDetailsParams,
          runWalletEffect,
        }),
    })),
  };
};
