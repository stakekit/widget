import {
  type IStorage,
  TonConnect,
  TonConnectUI,
  toUserFriendlyAddress,
  type Wallet,
} from "@tonconnect/ui";
import { createConnector } from "@wagmi/core";
import { Clock, Duration, Effect, Option, Schema, Stream } from "effect";
import { type Chain, UserRejectedRequestError } from "viem";

import type {
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import {
  WalletIntegrationError,
  WalletTestnetError,
} from "../../../wallet-errors.ts";
import type { WalletModal } from "../../../wallet-modal.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { toWagmiAccount } from "../../wagmi-seam.ts";
import { ton } from "../configured-chains.ts";
import {
  broadcastResult,
  requireOwnerAccount,
} from "../transaction-signing.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import {
  followAccounts,
  makeWagmiConnectorEvents,
} from "../wagmi-connector-events.ts";
import { asWalletRejection } from "../wallet-decline.ts";
import { asWidgetConnector } from "../wallet-signer.ts";
import {
  configMeta,
  type ExtraProps,
  type StorageItem,
} from "./ton-connector-meta.ts";
import {
  decodeTonInternalTransfer,
  tonCellHash,
  unsignedTonTransactionTonConnectCodec,
} from "./transaction.ts";

type TonConnectorOptions = Readonly<{
  runWalletEffect: RunWalletEffect;
  tonConnectManifestUrl: string | undefined;
  walletModal: WalletModal["Service"];
}>;

const ModalState = Schema.Struct({
  status: Schema.Literals(["opened", "closed"]),
});
const decodeModalState = Schema.decodeUnknownOption(ModalState);

const walletId = "tonconnect";

/** TON mainnet's network id; a testnet wallet reports `-3`. */
const mainnetId = "-239";

/** How long a wallet has to answer a transaction request. */
const requestLifetime = Duration.minutes(5);

/** TonConnect's `UserRejectsError`; it sets each error's own class name. */
const asTonRejection = asWalletRejection(
  ({ name }) => name === "UserRejectsError"
);

const createTonConnector = (
  walletDetailsParams: WalletDetailsParams,
  { runWalletEffect, tonConnectManifestUrl, walletModal }: TonConnectorOptions
) =>
  createConnector<unknown, ExtraProps, StorageItem>((config) => {
    // TonConnect keeps its session in the widget's wagmi storage: by default
    // it would share `ton-connect-storage_*` with a host's TonConnect, then
    // restore and disconnect the host's wallet.
    const storage = config.storage;
    const memory = new Map<string, string>();
    const tonConnectStorage: IStorage = storage
      ? {
          getItem: async (key) =>
            (await storage.getItem(`tonconnect:${key}`)) ?? null,
          removeItem: async (key) => {
            await storage.removeItem(`tonconnect:${key}`);
          },
          setItem: async (key, value) => {
            await storage.setItem(`tonconnect:${key}`, value);
          },
        }
      : {
          // Without wagmi storage nothing persists.
          getItem: async (key) => memory.get(key) ?? null,
          removeItem: async (key) => void memory.delete(key),
          setItem: async (key, value) => void memory.set(key, value),
        };
    const tonconnectUI = new TonConnectUI({
      connector: new TonConnect({
        manifestUrl:
          tonConnectManifestUrl ??
          "https://dapp.stakek.it/tonconnect-manifest.json",
        storage: tonConnectStorage,
      }),
      // TON Connect UI 6 lists Gram Wallet among the other wallets by default;
      // keep its own mobile button.
      uiPreferences: { withSecondaryButton: true },
    });

    let deferred: {
      resolve: (wallet: Wallet) => void;
      reject: (reason: unknown) => void;
    } | null = null;
    let connectedWallet: Wallet | null = null;
    // TON releases only the picker suspension it started, never AppKit's.
    let ownsSuspension = false;
    let connecting = false;
    const releaseSuspension = () => {
      if (!ownsSuspension) return Promise.resolve();
      ownsSuspension = false;
      return runWalletEffect(walletModal.presentationOpen.set(false));
    };

    const events = makeWagmiConnectorEvents(config.emitter);
    const accounts = followAccounts(events);
    const unsubscribeStatus = tonconnectUI.onStatusChange((wallet) => {
      connectedWallet = wallet;
      if (wallet) deferred?.resolve(wallet);
      else accounts.reported([]);
    });

    // TonConnect renders its modal outside the picker, so the picker steps
    // aside while it is open. A connect in flight releases it once settled;
    // any other close (e.g. a transaction prompt) releases it at once.
    const unsubscribeModal = tonconnectUI.onModalStateChange((state) => {
      const status = Option.getOrUndefined(decodeModalState(state))?.status;
      if (status === "opened") {
        ownsSuspension = true;
        void runWalletEffect(walletModal.presentationOpen.set(true));
      }
      if (status === "closed") {
        deferred?.reject(
          new UserRejectedRequestError(new Error("TonConnect was dismissed"))
        );
        if (!connecting) void releaseSuspension();
      }
    });
    const releaseListeners = () => {
      unsubscribeStatus();
      unsubscribeModal();
    };

    const connectedAddress = () =>
      connectedWallet && toUserFriendlyAddress(connectedWallet.account.address);

    const sendTransaction = (tx: string, from: string | undefined) =>
      Effect.gen(function* () {
        const { message } = yield* Schema.decodeEffect(
          Schema.fromJsonString(unsignedTonTransactionTonConnectCodec)
        )(tx).pipe(
          Effect.mapError(
            (cause) =>
              new WalletIntegrationError({
                cause,
                message: cause.message,
                operation: "ton-decode-transaction",
              })
          )
        );
        const transfer = yield* decodeTonInternalTransfer(message).pipe(
          Effect.mapError(
            (cause) =>
              new WalletIntegrationError({
                cause,
                message: cause.message,
                operation: "ton-decode-message",
              })
          )
        );
        const now = yield* Clock.currentTimeMillis;

        const result = yield* Effect.tryPromise({
          try: () =>
            tonconnectUI.sendTransaction({
              messages: [transfer],
              network: mainnetId,
              ...(from === undefined ? {} : { from }),
              // Epoch seconds.
              validUntil:
                Math.floor(now / 1000) + Duration.toSeconds(requestLifetime),
            }),
          catch: (cause) =>
            new WalletIntegrationError({
              cause: asTonRejection(cause),
              message: cause instanceof Error ? cause.message : String(cause),
              operation: "ton-send-transaction",
            }),
        });

        return yield* tonCellHash(result.boc).pipe(
          Effect.mapError(
            (cause) =>
              new WalletIntegrationError({
                cause,
                message: cause.message,
                operation: "ton-transaction-hash",
              })
          )
        );
      });

    return {
      ...walletDetailsParams,
      id: walletId,
      name: "TonConnect",
      type: configMeta.type,
      ...asWidgetConnector({
        signer: {
          signTransaction: ({ owner, tx }) =>
            Effect.suspend(() =>
              requireOwnerAccount("transaction", owner, connectedAddress())
            ).pipe(
              Effect.andThen(() =>
                broadcastResult(
                  sendTransaction(tx, connectedWallet?.account.address)
                )
              )
            ),
        },
        releaseListeners,
      }),
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        await config.storage?.removeItem("ton.disconnected");

        const wallet: Wallet =
          connectedWallet ??
          (await (async () => {
            connecting = true;
            try {
              await tonconnectUI.openModal();
              // Bridge TonConnect's status callbacks to wagmi's connect promise.
              // @effect-diagnostics-next-line newPromise:off
              return await new Promise<Wallet>((resolve, reject) => {
                deferred = { resolve, reject };
              });
            } finally {
              deferred = null;
              connecting = false;
              // A selected wallet keeps the picker aside until it connects.
              await releaseSuspension();
            }
          })());

        if (wallet.account.chain !== mainnetId) {
          // Without its session, the next attempt asks for a wallet again.
          await tonconnectUI.disconnect().catch(() => undefined);
          connectedWallet = null;
          throw new WalletTestnetError({ walletId });
        }

        const userFriendlyAddress = toUserFriendlyAddress(
          wallet.account.address
        );

        accounts.connected([userFriendlyAddress]);
        return wagmiConnectResult(
          args?.withCapabilities,
          [userFriendlyAddress],
          ton.id
        );
      },
      disconnect: async () => {
        await config.storage?.setItem("ton.disconnected", true);
        accounts.disconnected();
        await tonconnectUI.disconnect();
        connectedWallet = null;
      },
      getAccounts: async () => {
        await tonconnectUI.connectionRestored;

        if (!connectedWallet) throw new Error("No wallet connected");

        return [
          toWagmiAccount(
            toUserFriendlyAddress(connectedWallet.account.address)
          ),
        ];
      },
      switchChain: async () => ton,
      getChainId: async () => ton.id,
      isAuthorized: async () => {
        await tonconnectUI.connectionRestored;

        const isDisconnected =
          await config.storage?.getItem("ton.disconnected");

        if (isDisconnected) return false;

        return connectedWallet?.account.chain === mainnetId;
      },
      ...events,
      getProvider: async () => ({}),
      $filteredChains: Stream.succeed<Chain[]>([ton]),
    };
  });

export const getTonConnectors = (
  options: TonConnectorOptions
): WalletList[number] => ({
  groupName: "TON",
  wallets: [
    () => ({
      id: walletId,
      name: "TonConnect",
      iconUrl: getWalletNetworkLogo("ton"),
      iconBackground: "transparent",
      availability: { _tag: "Remote" },
      chainGroup: {
        id: "ton",
        title: "TON",
        iconUrl: getWalletNetworkLogo("ton"),
      },
      createConnector: (walletDetailsParams) =>
        createTonConnector(walletDetailsParams, options),
    }),
  ],
});
