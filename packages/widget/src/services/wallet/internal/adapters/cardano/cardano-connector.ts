import { createConnector } from "@wagmi/core";
import { Effect, Stream } from "effect";
import type { Chain } from "viem";

import type {
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { toWagmiAccount } from "../../wagmi-seam.ts";
import { cardano } from "../configured-chains.ts";
import {
  signedPayloadResult,
  transactionUnavailable,
} from "../transaction-signing.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { makeWagmiConnectorEvents } from "../wagmi-connector-events.ts";
import { asWidgetConnector } from "../wallet-signer.ts";
import {
  configMeta,
  type ExtraProps,
  type StorageItem,
} from "./cardano-connector-meta.ts";
import {
  type Cip30Api,
  enableCardanoWallet,
  injectedCardanoWallets,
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

    return {
      ...walletDetailsParams,
      id: wallet.id,
      name: wallet.name,
      type: configMeta.type,
      ...asWidgetConnector({
        signer: {
          signTransaction: ({ tx }) =>
            connectedApi
              ? signedPayloadResult(signCardanoTransaction(connectedApi, tx))
              : Effect.fail(transactionUnavailable(wallet.id)),
        },
        // CIP-30 wallets send no events.
        releaseListeners: () => {},
      }),
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        await config.storage?.removeItem("cardano.disconnected");

        const { api, address } = await runWalletEffect(
          enableCardanoWallet(wallet.id).pipe(
            Effect.flatMap((api) =>
              usedAddress(api).pipe(Effect.map((address) => ({ api, address })))
            )
          )
        );
        connectedApi = api;

        await config.storage?.setItem("cardano.lastConnectedWallet", {
          address,
          id: wallet.id,
        });

        return wagmiConnectResult(
          args?.withCapabilities,
          [address],
          cardano.id
        );
      },
      disconnect: async () => {
        await config.storage?.setItem("cardano.disconnected", true);
        await config.storage?.removeItem("cardano.lastConnectedWallet");
        connectedApi = null;
      },
      getAccounts: async () => {
        if (!connectedApi) throw new Error("No wallet connected");

        const address = await runWalletEffect(usedAddress(connectedApi));
        return [toWagmiAccount(address)];
      },
      switchChain: async () => cardano,
      getChainId: async () => cardano.id,
      isAuthorized: async () => {
        const isDisconnected = await config.storage?.getItem(
          "cardano.disconnected"
        );

        if (isDisconnected) return false;

        const lastConnectedWallet = await config.storage?.getItem(
          "cardano.lastConnectedWallet"
        );

        if (!lastConnectedWallet) return false;

        return lastConnectedWallet.id === wallet.id;
      },
      ...makeWagmiConnectorEvents(config.emitter),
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
