import {
  type IStorage,
  type SendTransactionRequest,
  type SendTransactionResponse,
  TonConnect,
  TonConnectUI,
  type Traceable,
  toUserFriendlyAddress,
  type Wallet,
} from "@tonconnect/ui";
import { createConnector } from "@wagmi/core";
import {
  Clock,
  Duration,
  Effect,
  Exit,
  Option,
  Schema,
  Scope,
  Stream,
  Struct,
} from "effect";
import { type Chain, UserRejectedRequestError } from "viem";

import { someWalletError } from "../../../wallet-cancellation.ts";
import type {
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import {
  WalletIntegrationError,
  WalletOutcomeUnknownError,
  WalletTestnetError,
} from "../../../wallet-errors.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import { toWagmiAccount } from "../../wagmi-seam.ts";
import { ton } from "../configured-chains.ts";
import { pageShownFor } from "../page-visible.ts";
import type { SdkDialogOptions } from "../sdk-dialogs.ts";
import {
  broadcastResult,
  requireOwnerAccount,
  sendFailure,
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

type TonConnectorOptions = SdkDialogOptions &
  Readonly<{ tonConnectManifestUrl: string | undefined }>;

const ModalState = Schema.Struct({
  status: Schema.Literals(["opened", "closed"]),
});
const decodeModalState = Schema.decodeUnknownOption(ModalState);

const walletId = "tonconnect";

/** TON mainnet's network id; a testnet wallet reports `-3`. */
const mainnetId = "-239";

/** How long a wallet can still send a requested transaction. */
const requestLifetime = Duration.minutes(5);

/**
 * How long an answer may take to arrive after that. TonConnect receives none
 * while the page is hidden, and reconnects once it is shown again.
 */
const answerDelivery = Duration.seconds(30);

/** TonConnect's `UserRejectsError`; it sets each error's own class name. */
const asTonRejection = asWalletRejection(
  ({ name }) => name === "UserRejectsError"
);

/**
 * TonConnect's errors for a request its SDK or the wallet refused as such. Its
 * `UnknownError` is not among them: Tonkeeper answers with it when the answer
 * to a broadcast was lost. Nor is `WalletTransportError`, for a wallet that
 * answered with something else than TonConnect's answers.
 */
const notSentErrors: ReadonlySet<string> = new Set([
  "BadRequestError",
  "MethodNotSupportedError",
  "UnknownAppError",
  "WalletNotConnectedError",
  "WalletNotSupportFeatureError",
  "WalletWrongNetworkError",
]);

/** How the SDK words what it refuses with its plain `TonConnectError`. */
const notSentMessage =
  /SendTransactionRequest validation failed|Trying to send bridge request without session/;

/** Whether the wallet surely sent nothing. */
const wasNotSent = (cause: unknown) =>
  someWalletError(
    cause,
    ({ message, name }) =>
      (name !== undefined && notSentErrors.has(name)) ||
      (message !== undefined && notSentMessage.test(message))
  );

type SendOptions = Readonly<{
  onRequestSent?: () => void;
  signal?: AbortSignal;
  traceId?: string;
}>;

/**
 * Closing the dialog of a request makes TonConnect's UI abort it, although
 * the wallet can still answer. Here the request goes on without the UI's
 * signal, and its answer stays readable.
 */
class LastingTonConnect extends TonConnect {
  private readonly answers = new WeakMap<
    SendTransactionRequest,
    Promise<Traceable<SendTransactionResponse>>
  >();

  /** The wallet's answer to `request`, if the UI has passed it on. */
  answerTo(request: SendTransactionRequest) {
    return this.answers.get(request);
  }

  override sendTransaction(
    request: SendTransactionRequest,
    options: SendOptions | (() => void) = {}
  ): Promise<Traceable<SendTransactionResponse>> {
    const answer = super.sendTransaction(
      request,
      typeof options === "function"
        ? { onRequestSent: options }
        : Struct.omit(options, ["signal"])
    );
    this.answers.set(request, answer);
    return answer;
  }
}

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
    const tonConnect = new LastingTonConnect({
      manifestUrl:
        tonConnectManifestUrl ??
        "https://dapp.stakek.it/tonconnect-manifest.json",
      storage: tonConnectStorage,
    });
    const tonconnectUI = new TonConnectUI({
      connector: tonConnect,
      // TON Connect UI 6 lists Gram Wallet among the other wallets by default;
      // keep its own mobile button.
      uiPreferences: { withSecondaryButton: true },
      // The UI's own restore deletes `ton-connect-ui_wallet-info` when it finds
      // no session. The page has one such record, which can be a host's.
      restoreConnection: false,
    });

    let deferred: {
      resolve: (wallet: Wallet) => void;
      reject: (reason: unknown) => void;
    } | null = null;
    let connectedWallet: Wallet | null = null;
    /** Holds the picker aside while TonConnect's modal needs it to. */
    let suspension: Scope.Closeable | undefined;
    let connecting = false;
    const releaseSuspension = async () => {
      const held = suspension;
      suspension = undefined;
      if (held) await runWalletEffect(Scope.close(held, Exit.void));
    };

    const events = makeWagmiConnectorEvents(config.emitter);
    const accounts = followAccounts(events);
    const unsubscribeStatus = tonconnectUI.onStatusChange(
      (wallet) => {
        connectedWallet = wallet;
        if (wallet) deferred?.resolve(wallet);
        else accounts.reported([]);
      },
      (error) => {
        // The dialog shows a refusal itself and lets the user try again. In a
        // wallet's own browser there is no dialog.
        if (tonconnectUI.modalState.status === "opened") return;
        deferred?.reject(asTonRejection(error));
      }
    );
    // After the subscription, which learns the restored wallet.
    const connectionRestored = tonConnect.restoreConnection();

    // TonConnect renders its modal outside the picker, so the picker steps
    // aside while it is open. A connect in flight releases it once settled;
    // any other close (e.g. a transaction prompt) releases it at once.
    const unsubscribeModal = tonconnectUI.onModalStateChange((state) => {
      const status = Option.getOrUndefined(decodeModalState(state))?.status;
      if (status === "opened" && !suspension) {
        suspension = Scope.makeUnsafe();
        void runWalletEffect(
          walletModal.presentationOpen.hold.pipe(Scope.provide(suspension))
        );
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
        const request: SendTransactionRequest = {
          messages: [transfer],
          network: mainnetId,
          ...(from === undefined ? {} : { from }),
          // Epoch seconds.
          validUntil:
            Math.floor(now / 1000) + Duration.toSeconds(requestLifetime),
        };

        const result = yield* Effect.tryPromise({
          try: () =>
            tonconnectUI
              // Not `error`: a closed dialog would announce a cancelled
              // transaction the wallet can still send.
              .sendTransaction(request, {
                notifications: ["before", "success"],
              })
              .catch((error: unknown) => {
                const answer = tonConnect.answerTo(request);
                if (!answer) throw error;
                return answer;
              }),
          catch: (cause) =>
            new WalletIntegrationError({
              cause: asTonRejection(cause),
              message: cause instanceof Error ? cause.message : String(cause),
              operation: "ton-send-transaction",
            }),
        }).pipe(
          Effect.mapError(
            sendFailure(
              (cause) =>
                // The UI refused it before it reached the session.
                tonConnect.answerTo(request) === undefined || wasNotSent(cause)
            )
          ),
          Effect.raceFirst(
            Effect.sleep(requestLifetime).pipe(
              Effect.andThen(pageShownFor(answerDelivery)),
              Effect.andThen(
                Effect.fail(
                  new WalletOutcomeUnknownError({
                    cause: new WalletIntegrationError({
                      message:
                        "The wallet did not answer before the request expired",
                      operation: "ton-send-transaction",
                    }),
                  })
                )
              )
            )
          )
        );

        // The wallet sent it, whatever its answer reads like.
        return yield* tonCellHash(result.boc).pipe(
          Effect.mapError(
            (cause) =>
              new WalletOutcomeUnknownError({
                cause: new WalletIntegrationError({
                  cause,
                  message: cause.message,
                  operation: "ton-transaction-hash",
                }),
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
              // Bridge TonConnect's status callbacks to wagmi's connect
              // promise. A wallet's own browser may answer before `openModal`.
              // @effect-diagnostics-next-line newPromise:off
              const answered = new Promise<Wallet>((resolve, reject) => {
                deferred = { resolve, reject };
              });
              const [answer] = await Promise.all([
                answered,
                tonconnectUI.openModal(),
              ]);
              return answer;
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
        await connectionRestored;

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
        await connectionRestored;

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
