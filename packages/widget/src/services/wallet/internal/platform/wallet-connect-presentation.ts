import type { ChainNamespace } from "@reown/appkit/networks";
import {
  Cause,
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Queue,
  Schema,
  type Scope,
  Semaphore,
  Stream,
  SubscriptionRef,
  Predicate,
} from "effect";
import { UserRejectedRequestError } from "viem";

import { WalletIntegrationError } from "../../wallet-errors.ts";
import { WalletModal, type WalletModalOpening } from "../../wallet-modal.ts";
import {
  openDeepLink,
  type WalletApp,
  walletAppChoice,
} from "./wallet-connect-deep-link.ts";
import { walletConnectPageClients } from "./wallet-connect-page-clients.ts";

export type WalletConnectModal = Readonly<{
  open: (options: { uri: string; namespace?: ChainNamespace }) => Promise<void>;
  close: () => Promise<void>;
  resetWcConnection: () => void;
  /** Delivers AppKit's raw state snapshots; decoded before use. */
  subscribeState: (listener: (state: unknown) => void) => () => void;
}>;

type PendingConnection<A> = Readonly<{
  fiber: Fiber.Fiber<A, WalletIntegrationError>;
  uris: Stream.Stream<string>;
}>;

/**
 * One pending SDK approval. Pass the same connection to every `connect` that
 * should resume it rather than start another.
 */
export type WalletConnectConnection<A> = Readonly<{
  effect: Effect.Effect<A, WalletIntegrationError>;
  /** Its in-flight handoff, per presentation. */
  pending: WeakMap<object, PendingConnection<A>>;
}>;

export const makeWalletConnectConnection = <A>(
  effect: Effect.Effect<A, WalletIntegrationError>
): WalletConnectConnection<A> => ({ effect, pending: new WeakMap() });

type WalletConnectInput<A> = Readonly<{
  connection: WalletConnectConnection<A>;
  subscribeUri: (
    publish: (uri: string) => void
  ) => Effect.Effect<void, WalletIntegrationError, Scope.Scope>;
  /**
   * Wallet-specific deep link for a pairing URI. The presentation opens it
   * once per distinct URI of a handoff, alongside the QR dialog.
   */
  deepLink?: (uri: string) => string | undefined;
  /**
   * The app `deepLink` leads to. Once it approved, each request reopens it,
   * unless the user picked another wallet in the dialog.
   */
  app?: () => WalletApp | undefined;
  /** What `walletAppChoice` knows the approved session by. */
  appSession?: (approved: A) => string;
  namespace?: ChainNamespace;
  /** The picker opening the attempt began in; the current one by default. */
  opening?: WalletModalOpening;
}>;

export type WalletConnectPresentation = Readonly<{
  connect: <A>(
    input: WalletConnectInput<A>
  ) => Effect.Effect<A, WalletIntegrationError>;
}>;

type PresentationEvent =
  | { readonly type: "uri"; readonly uri: string }
  | { readonly type: "closed" }
  | { readonly type: "opened" };

const ModalState = Schema.Struct({ open: Schema.Boolean });
const decodeModalState = Schema.decodeUnknownOption(ModalState);

const presentationError = (operation: string, cause?: unknown) =>
  new WalletIntegrationError({
    cause,
    message: "WalletConnect presentation failed",
    operation,
  });

export const makeWalletConnectPresentation = Effect.fn(
  "makeWalletConnectPresentation"
)(function* (
  loadModal: Effect.Effect<WalletConnectModal, WalletIntegrationError>,
  openLink: (url: string) => void
) {
  const owner = yield* Effect.scope;
  const walletModal = yield* WalletModal;
  const connectionPermit = yield* Semaphore.make(1);
  const modalPermit = yield* Semaphore.make(1);
  // Keys this presentation's entries in each connection's `pending`.
  const presentationKey = {};
  let loadedModal: WalletConnectModal | undefined;
  let presentationOwner: object | undefined;
  let loadingModal:
    | Fiber.Fiber<WalletConnectModal, WalletIntegrationError>
    | undefined;
  const getModal = Effect.gen(function* () {
    if (loadedModal) return loadedModal;
    const loading =
      loadingModal ??
      (yield* loadModal.pipe(
        Effect.tap((modal) =>
          Effect.sync(() => {
            loadedModal = modal;
          })
        ),
        Effect.forkIn(owner)
      ));
    loadingModal = loading;
    loading.addObserver(() => {
      loadingModal = undefined;
    });
    loadedModal = yield* Fiber.join(loading);
    return loadedModal;
  });

  const getConnection = Effect.fn("WalletConnectPresentation.getConnection")(
    function* <A>({ connection, subscribeUri }: WalletConnectInput<A>) {
      const existing = connection.pending.get(presentationKey);
      if (existing) return existing;

      const latestUri = yield* SubscriptionRef.make<string | undefined>(
        undefined
      );
      const fiber = yield* Effect.gen(function* () {
        const uris = yield* Effect.acquireRelease(
          Queue.unbounded<string>(),
          (queue) => Queue.shutdown(queue)
        );
        yield* subscribeUri((uri) => {
          Queue.offerUnsafe(uris, uri);
        });
        const source = yield* Stream.fromQueue(uris).pipe(
          Stream.runForEach((uri) => SubscriptionRef.set(latestUri, uri)),
          Effect.andThen(Effect.never),
          Effect.forkScoped({ startImmediately: true })
        );
        return yield* connection.effect.pipe(
          Effect.raceFirst(Fiber.join(source))
        );
      }).pipe(Effect.scoped, Effect.forkIn(owner));
      const pending: PendingConnection<A> = {
        fiber,
        uris: SubscriptionRef.changes(latestUri).pipe(
          Stream.filter(Predicate.isNotUndefined),
          Stream.changes
        ),
      };
      connection.pending.set(presentationKey, pending);
      fiber.addObserver(() => {
        connection.pending.delete(presentationKey);
      });
      return pending;
    },
    connectionPermit.withPermits(1)
  );

  const connect: WalletConnectPresentation["connect"] = Effect.fn(
    "WalletConnectPresentation.connect"
  )(function* <A>(input: WalletConnectInput<A>) {
    if (owner.state._tag === "Closed") {
      return yield* presentationError("wallet-connect-disposed");
    }

    const opening = input.opening ?? (yield* walletModal.connectOpen.opening);
    const requestOwner = {};
    const releasePresentation = Effect.gen(function* () {
      if (presentationOwner !== requestOwner) return;
      presentationOwner = undefined;
      yield* walletModal.presentationOpen.set(false);
    });
    const cancelled = presentationError(
      "wallet-connect-cancelled",
      new UserRejectedRequestError(new Error("WalletConnect dialog closed"))
    );
    // Ending the picker opening hides this presentation at once; the request
    // itself is interrupted and closes the QR dialog as it unwinds.
    yield* opening.onEnd(releasePresentation);
    const pending = yield* getConnection(input);
    let presented = false;
    const request = Effect.gen(function* () {
      const events = yield* Queue.unbounded<PresentationEvent>();
      yield* Effect.addFinalizer(() =>
        Queue.shutdown(events).pipe(Effect.asVoid)
      );
      const source = yield* pending.uris.pipe(
        Stream.runForEach((uri) => Queue.offer(events, { type: "uri", uri })),
        Effect.andThen(Effect.never),
        Effect.forkScoped({ startImmediately: true })
      );
      const present = Effect.gen(function* () {
        const first = yield* Queue.take(events);
        if (first.type !== "uri") return yield* Effect.never;

        const modal = yield* getModal;
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            presentationOwner = requestOwner;
            presented = true;
            const connectedApp = walletAppChoice.stored();
            // The last pairing's wallet must not count as picked in this one.
            modal.resetWcConnection();
            return connectedApp;
          }),
          (connectedApp, exit) =>
            Effect.gen(function* () {
              yield* releasePresentation;
              const app = Exit.isSuccess(exit) ? input.app?.() : undefined;
              if (app) walletAppChoice.set(app);
              yield* Effect.tryPromise({
                try: () => modal.close(),
                catch: (cause) =>
                  presentationError("wallet-connect-close", cause),
              }).pipe(Effect.catch((error) => Effect.logError(error)));
              if (Exit.isSuccess(exit)) {
                walletAppChoice.forgetWebsiteInIframe();
                return;
              }
              modal.resetWcConnection();
              walletAppChoice.restore(connectedApp);
            })
        );
        let wasOpen = false;
        yield* Effect.acquireRelease(
          Effect.try({
            try: () =>
              modal.subscribeState((state) => {
                // Snapshots without a boolean `open` carry no visibility change.
                const open = Option.getOrUndefined(
                  decodeModalState(state)
                )?.open;
                if (open === undefined) return;
                if (open) Queue.offerUnsafe(events, { type: "opened" });
                if (wasOpen && !open)
                  Queue.offerUnsafe(events, { type: "closed" });
                wasOpen = open;
              }),
            catch: (cause) =>
              presentationError("wallet-connect-subscribe", cause),
          }),
          (unsubscribe) => Effect.sync(unsubscribe)
        );

        let event: PresentationEvent = first;
        while (true) {
          if (event.type === "closed") return yield* cancelled;
          if (event.type === "opened") {
            yield* walletModal.presentationOpen.set(true);
          } else {
            const uri = event.uri;
            const deepLink = input.deepLink?.(uri);
            if (deepLink) {
              yield* Effect.try({
                try: () => openLink(deepLink),
                catch: (cause) =>
                  presentationError("wallet-connect-deep-link", cause),
              }).pipe(Effect.catch((error) => Effect.logError(error)));
            }
            // Finish the SDK's non-abortable open before another request owns it.
            yield* Effect.tryPromise({
              try: () =>
                modal.open({
                  uri,
                  ...(input.namespace && { namespace: input.namespace }),
                }),
              catch: (cause) => presentationError("wallet-connect-open", cause),
            }).pipe(Effect.uninterruptible);
          }
          event = yield* Queue.take(events);
        }
      });

      // Cancelling this handoff leaves its protocol approval available for retry.
      return yield* Fiber.join(pending.fiber).pipe(
        Effect.raceFirst(present),
        Effect.raceFirst(Fiber.join(source))
      );
    }).pipe(Effect.scoped, modalPermit.withPermits(1));

    const fiber = yield* opening.run(request).pipe(
      // Only the picker opening ending interrupts the request without
      // interrupting this fiber: report it as the user's cancellation.
      Effect.catchCauseIf(Cause.hasInterruptsOnly, () =>
        Effect.fail(cancelled)
      ),
      Effect.forkIn(owner)
    );
    const approved = yield* Fiber.join(fiber).pipe(
      Effect.ensuring(Fiber.interrupt(fiber))
    );
    const session = input.appSession?.(approved);
    if (session === undefined) return approved;
    // Without a pairing, the choice is still the last connected wallet's.
    if (presented) walletAppChoice.keep(session);
    else walletAppChoice.use(session);
    return approved;
  });

  return { connect } satisfies WalletConnectPresentation;
});

// The page's AppKit (`walletConnectPageClients`), with this presentation's
// own requests and viewport.
const loadModal = Effect.tryPromise({
  try: async (): Promise<WalletConnectModal> => {
    const modal = await walletConnectPageClients.appKit();
    let restoreViewport: (() => void) | undefined;
    return {
      open: async (options) => {
        const network = options.namespace
          ? modal.getCaipNetwork(options.namespace)
          : undefined;
        if (network) modal.setCaipNetwork(network);
        await modal.open(options);
        const element = document.querySelector<HTMLElement>("w3m-modal");
        if (element && !restoreViewport) {
          const { width, height } = element.style;
          // Host-page overflow must not enlarge AppKit's fixed mobile viewport.
          element.style.width = "100vw";
          element.style.height = "100dvh";
          restoreViewport = () => {
            element.style.width = width;
            element.style.height = height;
          };
        }
      },
      close: async () => {
        try {
          await modal.close();
        } finally {
          restoreViewport?.();
          restoreViewport = undefined;
        }
      },
      resetWcConnection: () => modal.resetWcConnection(),
      subscribeState: (listener) => modal.subscribeState(listener),
    };
  },
  catch: (cause) => presentationError("wallet-connect-load", cause),
});

export class WalletConnectPresentationPlatform extends Context.Service<
  WalletConnectPresentationPlatform,
  Readonly<{
    make: Effect.Effect<WalletConnectPresentation, never, Scope.Scope>;
  }>
>()(
  "@stakekit/widget/services/wallet/internal/platform/wallet-connect-presentation/WalletConnectPresentationPlatform"
) {
  static readonly layer = Layer.effect(
    WalletConnectPresentationPlatform,
    Effect.gen(function* () {
      const presentation = yield* makeWalletConnectPresentation(
        loadModal,
        openDeepLink
      );
      return WalletConnectPresentationPlatform.of({
        make: Effect.succeed(presentation),
      });
    })
  );
}
