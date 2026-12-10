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
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { toWagmiAccount } from "../../wagmi-seam.ts";
import { tron } from "../configured-chains.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { makeWagmiConnectorEvents } from "../wagmi-connector-events.ts";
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
  tronLink: Schema.Struct({}),
});

const adapterWallet = (
  adapter: () => TronAdapter,
  walletId: string
): TronWallet => ({
  address: () => adapter().address,
  connect: () =>
    adapter()
      .connect()
      .catch((error: unknown) => {
        if (error instanceof WalletNotFoundError) {
          throw new WalletNotAvailableError({ walletId });
        }
        throw error;
      }),
  disconnect: () => adapter().disconnect(),
  signTransaction: (transaction) => adapter().signTransaction(transaction),
  isAuthorized: async () => adapter().connected && !!adapter().address,
});

/**
 * The Ledger wallet. Its SDK bundles TronWeb, WebHID and its own account
 * picker, most of the Tron family's weight, so `import()` loads it when the
 * user connects a Ledger rather than with the family.
 */
const ledgerWallet = (): TronWallet => {
  let ledger: TronAdapter | undefined;
  // Concurrent connects share one load; a failed load is retried next time.
  let loading: Promise<TronAdapter> | undefined;
  const loadedLedger = () => {
    if (!ledger) throw new Error("Ledger is not connected");
    return ledger;
  };
  const wallet = adapterWallet(loadedLedger, configMeta.tronLedger.id);
  return {
    ...wallet,
    address: () => ledger?.address ?? null,
    connect: async (input) => {
      loading ??= import("@tronweb3/tronwallet-adapter-ledger").then(
        ({ LedgerAdapter }) => (ledger = new LedgerAdapter()),
        (cause: unknown) => {
          loading = undefined;
          throw cause;
        }
      );
      await loading;
      await wallet.connect(input);
    },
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
    wallet.onEnded?.(() => config.emitter.emit("disconnect"));
    const accounts = () => {
      const address = wallet.address();
      if (!address) throw new Error("No account found");
      return [toWagmiAccount(address)];
    };
    return {
      ...walletDetailsParams,
      id: configMeta[metaConfig].id,
      name: configMeta[metaConfig].name,
      type: configMeta[metaConfig].type,
      signTransaction: wallet.signTransaction,
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        await wallet.connect({ isReconnecting: args?.isReconnecting ?? false });

        await config.storage?.removeItem("tron.disconnected");

        return wagmiConnectResult(args?.withCapabilities, accounts(), tron.id);
      },
      disconnect: async () => {
        await config.storage?.setItem("tron.disconnected", true);
        await wallet.disconnect();
      },
      getAccounts: async () => accounts(),
      switchChain: async () => tron,
      getChainId: async () => tron.id,
      isAuthorized: async () => {
        const isDisconnected =
          await config.storage?.getItem("tron.disconnected");

        if (isDisconnected) return false;

        return wallet.isAuthorized();
      },
      ...makeWagmiConnectorEvents(config.emitter),
      getProvider: async () => wallet,
      $filteredChains: Stream.succeed<Chain[]>([tron]),
    };
  });

export const getTronConnectors = ({
  walletConnectProtocol,
  runWalletEffect,
}: {
  readonly walletConnectProtocol: WalletConnectProtocol;
  readonly runWalletEffect: RunWalletEffect;
}): WalletList[number] => {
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
      let adapter = makeAdapter();
      // The adapters stop discovery after their first timeout, so one that
      // gave up never sees an extension installed or enabled later.
      const currentAdapter = () => {
        if (
          adapter.readyState === WalletReadyState.NotFound &&
          isInjected(globalThis)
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
              adapter.readyState === WalletReadyState.Found ||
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
            wallet: ledgerWallet(),
          }),
      }),
    ],
  };
};
