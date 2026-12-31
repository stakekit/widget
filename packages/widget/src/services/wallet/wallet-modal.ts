import {
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Ref,
  Scope,
  Stream,
  SubscriptionRef,
} from "effect";

/**
 * One opening of a modal: from a `set` call until the next one. Work that is
 * only relevant to this opening runs through `run`; ending the opening
 * interrupts it.
 */
export type WalletModalOpening = Readonly<{
  /**
   * Runs `effect` as part of this opening. Ending the opening interrupts it at
   * its next async boundary; once the opening has ended, `effect` never starts.
   */
  readonly run: <A, E, R>(
    effect: Effect.Effect<A, E, R>
  ) => Effect.Effect<A, E, R>;
  /** Runs `finalizer` when this opening ends, or now if it already has. */
  readonly onEnd: (finalizer: Effect.Effect<unknown>) => Effect.Effect<void>;
}>;

type WalletModalOpenState = Readonly<{
  readonly changes: Stream.Stream<boolean>;
  readonly current: Effect.Effect<boolean>;
  /** The opening in effect now. */
  readonly opening: Effect.Effect<WalletModalOpening>;
  /**
   * Ends the current opening, even when `open` is unchanged, and starts the
   * next. Its work is interrupted without being awaited: that work may itself
   * end the opening, directly or through a fiber it awaits.
   */
  readonly set: (open: boolean) => Effect.Effect<void>;
}>;

const makeOpening = (scope: Scope.Scope): WalletModalOpening => ({
  run: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        if (scope.state._tag === "Closed") return yield* Effect.interrupt;
        // Not started immediately: a synchronous start could end the opening
        // before the finalizer below knows which fiber to spare.
        const fiber = yield* Effect.forkDetach(effect, {
          uninterruptible: false,
        });
        yield* Scope.addFinalizer(
          scope,
          Effect.gen(function* () {
            // Work that ends its own opening finishes what it is doing.
            if ((yield* Effect.fiberId) === fiber.id) return;
            yield* Fiber.interrupt(fiber).pipe(
              Effect.forkDetach({ startImmediately: true })
            );
          })
        );
        return yield* restore(Fiber.join(fiber)).pipe(
          Effect.onInterrupt(() => Fiber.interrupt(fiber))
        );
      })
    ),
  onEnd: (finalizer) => Scope.addFinalizer(scope, finalizer),
});

/**
 * An opening owned by the caller's Scope instead of a `WalletModal` dialog,
 * for a surface outside it such as a feature's own network picker. Closing
 * that Scope ends the opening.
 */
export const makeScopedWalletModalOpening: Effect.Effect<
  WalletModalOpening,
  never,
  Scope.Scope
> = Effect.map(Effect.scope, makeOpening);

const makeOpenState = Effect.gen(function* () {
  // Openings are children of the modal's Scope, so tearing the modal down ends
  // the current opening and its work too.
  const owner = yield* Effect.scope;
  const state = yield* SubscriptionRef.make(false);
  const makeCurrent = Effect.gen(function* () {
    const scope = yield* Scope.fork(owner);
    return { opening: makeOpening(scope), scope } as const;
  });
  const initial = yield* makeCurrent;
  const current = yield* Ref.make(initial);
  return {
    changes: SubscriptionRef.changes(state),
    current: SubscriptionRef.get(state),
    opening: Ref.get(current).pipe(Effect.map((value) => value.opening)),
    set: (open: boolean) =>
      Effect.uninterruptible(
        Effect.gen(function* () {
          const next = yield* makeCurrent;
          const previous = yield* Ref.getAndSet(current, next);
          yield* Scope.close(previous.scope, Exit.void);
          yield* SubscriptionRef.set(state, open);
        })
      ),
  } satisfies WalletModalOpenState;
});

/**
 * Whether a wallet SDK shows a dialog of its own on the page, such as AppKit.
 * Every open dialog of the Widget steps aside while one does: it would cover
 * the SDK's and take its presses.
 */
type WalletModalPresentation = Readonly<{
  readonly changes: Stream.Stream<boolean>;
  readonly current: Effect.Effect<boolean>;
  /** Holds the dialogs aside for the Scope, whatever other holds end. */
  readonly hold: Effect.Effect<void, never, Scope.Scope>;
}>;

const makePresentation = Effect.gen(function* () {
  const holds = yield* SubscriptionRef.make(0);
  return {
    changes: SubscriptionRef.changes(holds).pipe(
      Stream.map((count) => count > 0),
      Stream.changes
    ),
    current: Effect.map(SubscriptionRef.get(holds), (count) => count > 0),
    hold: Effect.acquireRelease(
      SubscriptionRef.update(holds, (count) => count + 1),
      () => SubscriptionRef.update(holds, (count) => count - 1)
    ),
  } satisfies WalletModalPresentation;
});

/**
 * The WalletConnect pairing link the wallet picker shows itself, on a page
 * where AppKit cannot show it, whatever started the pairing: a wallet chosen
 * in the picker, or a network switch the connected wallet approves anew. The
 * attempt belongs to the picker's opening either way, open or not.
 */
type WalletModalPairingLink = Readonly<{
  readonly changes: Stream.Stream<string | undefined>;
  readonly current: Effect.Effect<string | undefined>;
  /** Shows `uri` in place of any other for the Scope. */
  readonly show: (uri: string) => Effect.Effect<void, never, Scope.Scope>;
}>;

const makePairingLink = Effect.gen(function* () {
  const link = yield* SubscriptionRef.make<string | undefined>(undefined);
  return {
    changes: SubscriptionRef.changes(link),
    current: SubscriptionRef.get(link),
    show: (uri) =>
      Effect.acquireRelease(SubscriptionRef.set(link, uri), () =>
        SubscriptionRef.set(link, undefined)
      ),
  } satisfies WalletModalPairingLink;
});

export class WalletModal extends Context.Service<
  WalletModal,
  {
    readonly chainOpen: WalletModalOpenState;
    readonly closeChain: Effect.Effect<void>;
    readonly connectOpen: WalletModalOpenState;
    readonly openConnect: Effect.Effect<void>;
    readonly pairingLink: WalletModalPairingLink;
    readonly presentationOpen: WalletModalPresentation;
  }
>()("@stakekit/widget/services/wallet/wallet-modal/WalletModal") {
  static readonly layer = Layer.effect(
    WalletModal,
    Effect.gen(function* () {
      const chainOpen = yield* makeOpenState;
      const connectOpen = yield* makeOpenState;
      const pairingLink = yield* makePairingLink;
      const presentationOpen = yield* makePresentation;
      return WalletModal.of({
        chainOpen,
        closeChain: chainOpen.set(false),
        connectOpen,
        openConnect: connectOpen.set(true),
        pairingLink,
        presentationOpen,
      });
    })
  );
}
