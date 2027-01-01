import {
  type Adapter,
  WalletNotFoundError,
  WalletReadyState,
} from "@tronweb3/tronwallet-abstract-adapter";
import { BitKeepAdapter } from "@tronweb3/tronwallet-adapter-bitkeep";
import { TronLinkAdapter } from "@tronweb3/tronwallet-adapter-tronlink";
import { createConnector } from "@wagmi/core";
import { Effect, Schema, Stream } from "effect";

import type {
  Chain,
  WalletChainGroup,
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import { WalletNotAvailableError } from "../../../wallet-errors.ts";
import type { WalletConnectProtocol } from "../../platform/wallet-connect-protocol.ts";
import {
  getWalletNetworkLogo,
  getWalletTokenLogo,
  walletImages,
} from "../../runtime/assets.ts";
import { toWagmiAccount } from "../../wagmi-seam.ts";
import { tron } from "../configured-chains.ts";
import {
  connectBesideSdkDialogs,
  type SdkDialogOptions,
} from "../sdk-dialogs.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import {
  followAccounts,
  makeWagmiConnectorEvents,
} from "../wagmi-connector-events.ts";
import { asWidgetConnector } from "../wallet-signer.ts";
import { asTronRejection, makeTronSigner } from "./signer.ts";
import type {
  ExtraProps,
  StorageItem,
  TronWallet,
} from "./tron-connector-meta.ts";
import { configMeta } from "./tron-connector-meta.ts";
import { makeTronWalletConnect } from "./tron-wallet-connect.ts";

type TronAdapter = Pick<
  Adapter,
  | "address"
  | "connected"
  | "connect"
  | "disconnect"
  | "off"
  | "on"
  | "readyState"
  | "signTransaction"
>;

/** The providers the TronLink adapter accepts: TIP-1193 `window.tron` or legacy `window.tronLink`. */
const TronLinkProvider = Schema.Union([
  Schema.Struct({ tron: Schema.Struct({ isTronLink: Schema.Literal(true) }) }),
  Schema.Struct({ tronLink: Schema.Struct({}) }),
]);

/** The provider the Bitget adapter accepts (its `supportBitgetWallet` check). */
const BitgetProvider = Schema.Struct({
  isBitKeep: Schema.Literal(true),
  bitkeep: Schema.Struct({ tronLink: Schema.Struct({}) }),
});

/**
 * Forgets the account in this adapter only, and with it TronLink's listeners
 * on the page's provider.
 */
const forget = (adapter: TronAdapter) => {
  void adapter.disconnect().catch(() => undefined);
};

const adapterWallet = (
  /** None before the wallet's SDK has loaded. */
  adapter: () => TronAdapter | undefined,
  walletId: string
): TronWallet => {
  let report: (accounts: ReadonlyArray<string>) => void = () => {};
  const onAccountsChanged = (address: string) =>
    report(address ? [address] : []);
  const onDisconnect = () => report([]);

  let released = false;
  let followed: TronAdapter | undefined;
  const unfollow = () => {
    followed?.off("accountsChanged", onAccountsChanged);
    followed?.off("disconnect", onDisconnect);
    followed = undefined;
  };
  /** Follows the adapter in use, which replaces one that gave up. */
  const follow = () => {
    if (released) return;
    const next = adapter();
    if (next === followed) return;
    unfollow();
    followed = next;
    next?.on("accountsChanged", onAccountsChanged);
    next?.on("disconnect", onDisconnect);
  };
  const requireLive = () => {
    if (released) throw new Error("The Widget Instance has ended");
  };
  const current = () => {
    requireLive();
    follow();
    if (!followed) throw new Error("Tron wallet is not loaded");
    return followed;
  };

  return {
    address: () => current().address,
    connect: async () => {
      const connecting = current();
      try {
        await connecting.connect();
      } catch (error) {
        if (error instanceof WalletNotFoundError) {
          throw new WalletNotAvailableError({ walletId });
        }
        throw asTronRejection(error);
      } finally {
        // An answer after the release makes the adapter listen again.
        if (released) forget(connecting);
      }
      requireLive();
    },
    disconnect: () => current().disconnect(),
    signTransaction: (transaction) => current().signTransaction(transaction),
    isAuthorized: async () => current().connected && !!current().address,
    followAccounts: (listener) => {
      report = listener;
      follow();
      return () => {
        const last = followed;
        released = true;
        unfollow();
        report = () => {};
        if (!last) return;
        forget(last);
        // TronLink's adapter also listens once it finds the extension.
        last.on("readyStateChanged", () => forget(last));
      };
    },
  };
};

/** The root of each dialog of the Ledger SDK: preparing, accounts, address. */
const ledgerDialogs = ".ledger-modal-root";

/**
 * The Ledger wallet. Its SDK bundles TronWeb, WebHID and its own account
 * picker, most of the Tron family's weight, so `import()` loads it when the
 * user connects a Ledger rather than with the family.
 */
const ledgerWallet = (dialogs: SdkDialogOptions): TronWallet => {
  let ledger: TronAdapter | undefined;
  // One at a time: the SDK answers a second connect at once, without an
  // account, while the device still has the first.
  let connecting: Promise<void> | undefined;
  const wallet = adapterWallet(() => ledger, configMeta.tronLedger.id);
  const connect: TronWallet["connect"] = async (input) => {
    if (!ledger) {
      const { LedgerAdapter } =
        await import("@tronweb3/tronwallet-adapter-ledger");
      ledger = new LedgerAdapter();
    }
    await wallet.connect(input);
  };
  return {
    ...wallet,
    address: () => ledger?.address ?? null,
    connect: (input) =>
      connectBesideSdkDialogs(dialogs, ledgerDialogs, () => {
        connecting ??= connect(input).finally(() => {
          connecting = undefined;
        });
        return connecting;
      }),
    disconnect: async () => {
      if (ledger) await wallet.disconnect();
    },
    isAuthorized: async () => ledger !== undefined && wallet.isAuthorized(),
  };
};

const createTronConnector = ({
  wallet,
  metaConfig,
  walletDetailsParams,
}: {
  metaConfig: keyof typeof configMeta;
  wallet: TronWallet;
  walletDetailsParams: WalletDetailsParams;
}) =>
  createConnector<unknown, ExtraProps, StorageItem>((config) => {
    const events = makeWagmiConnectorEvents(config.emitter);
    const accounts = followAccounts(events);
    const connectedAddress = () => {
      const address = wallet.address();
      if (!address) throw new Error("No account found");
      return address;
    };
    return {
      ...walletDetailsParams,
      id: configMeta[metaConfig].id,
      name: configMeta[metaConfig].name,
      type: configMeta[metaConfig].type,
      ...asWidgetConnector({
        signer: makeTronSigner(wallet),
        releaseListeners: wallet.followAccounts(accounts.reported),
      }),
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        await wallet.connect({ isReconnecting: args?.isReconnecting ?? false });

        await config.storage?.removeItem("tron.disconnected");

        const address = connectedAddress();
        accounts.connected([address]);
        return wagmiConnectResult(args?.withCapabilities, [address], tron.id);
      },
      disconnect: async () => {
        await config.storage?.setItem("tron.disconnected", true);
        accounts.disconnected();
        await wallet.disconnect();
      },
      getAccounts: async () => [toWagmiAccount(connectedAddress())],
      switchChain: async () => tron,
      getChainId: async () => tron.id,
      isAuthorized: async () => {
        const isDisconnected =
          await config.storage?.getItem("tron.disconnected");

        if (isDisconnected) return false;

        return wallet.isAuthorized();
      },
      ...events,
      getProvider: async () => wallet,
      $filteredChains: Stream.succeed<Chain[]>([tron]),
    };
  });

export const getTronConnectors = ({
  walletConnectProtocol,
  runWalletEffect,
  walletModal,
}: {
  readonly walletConnectProtocol: WalletConnectProtocol;
} & SdkDialogOptions): WalletList[number] => {
  const tronChainGroup = {
    iconUrl: getWalletNetworkLogo("tron"),
    title: "Tron",
    id: "tron",
  } satisfies WalletChainGroup;

  const extension =
    ({
      metaConfig,
      iconUrl,
      installUrl,
      isInjected,
      makeAdapter,
    }: {
      readonly metaConfig: "tronLink" | "tronBg";
      readonly iconUrl: string;
      readonly installUrl: string;
      readonly isInjected: (page: unknown) => boolean;
      readonly makeAdapter: () => TronAdapter;
    }): WalletList[number]["wallets"][number] =>
    () => {
      // Made on first use: a new adapter listens to the page's provider, and
      // only a connector releases it. Wallets are described more than once.
      let adapter: TronAdapter | undefined;
      const currentAdapter = () => {
        // The adapters stop discovery after their first timeout, so one that
        // gave up never sees an extension installed or enabled later.
        if (
          !adapter ||
          (adapter.readyState === WalletReadyState.NotFound &&
            isInjected(globalThis))
        ) {
          adapter = makeAdapter();
        }
        return adapter;
      };
      return {
        id: configMeta[metaConfig].id,
        name: configMeta[metaConfig].name,
        iconUrl,
        iconBackground: "#fff",
        chainGroup: tronChainGroup,
        availability: {
          _tag: "Injected",
          detect: Effect.sync(
            () =>
              currentAdapter().readyState === WalletReadyState.Found ||
              isInjected(globalThis)
          ),
          installUrl,
        },
        createConnector: (walletDetailsParams) =>
          createTronConnector({
            walletDetailsParams,
            metaConfig,
            wallet: adapterWallet(currentAdapter, configMeta[metaConfig].id),
          }),
      };
    };

  // The picker offers the store page instead of the adapters opening a tab.
  const adapterConfig = { openUrlWhenWalletNotFound: false };

  return {
    groupName: "Tron",
    wallets: [
      extension({
        metaConfig: "tronLink",
        iconUrl: getWalletTokenLogo("trx"),
        installUrl:
          "https://chromewebstore.google.com/detail/tronlink/ibnejdfjmmkpcnlpebklmnkoeoihofec",
        isInjected: Schema.is(TronLinkProvider),
        makeAdapter: () => new TronLinkAdapter(adapterConfig),
      }),
      () => ({
        id: configMeta.tronWc.id,
        name: configMeta.tronWc.name,
        iconUrl: walletImages.wcLogo,
        iconBackground: "#fff",
        availability: { _tag: "Remote" },
        chainGroup: tronChainGroup,
        createConnector: (walletDetailsParams) =>
          createTronConnector({
            walletDetailsParams,
            metaConfig: "tronWc",
            wallet: makeTronWalletConnect({
              walletConnectProtocol,
              runWalletEffect,
            }),
          }),
      }),
      extension({
        metaConfig: "tronBg",
        iconUrl: walletImages.bitget,
        installUrl:
          "https://chromewebstore.google.com/detail/bitget-wallet-crypto-web3/jiidiaalihmmhddjgbnbgdfflelocpak",
        isInjected: Schema.is(BitgetProvider),
        makeAdapter: () => new BitKeepAdapter(adapterConfig),
      }),
      () => ({
        id: configMeta.tronLedger.id,
        name: configMeta.tronLedger.name,
        iconUrl: walletImages.ledgerLogo,
        iconBackground: "#fff",
        availability: { _tag: "Remote" },
        chainGroup: tronChainGroup,
        createConnector: (walletDetailsParams) =>
          createTronConnector({
            walletDetailsParams,
            metaConfig: "tronLedger",
            wallet: ledgerWallet({ runWalletEffect, walletModal }),
          }),
      }),
    ],
  };
};
