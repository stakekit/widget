import {
  Context,
  Effect,
  Layer,
  Option,
  Schema,
  Semaphore,
  Stream,
  SubscriptionRef,
} from "effect";

import { makeScopedSerialOperations } from "../../shared/effect/scoped-serial-operations.ts";
import {
  sameWalletCommandIdentity,
  type WalletCommandIdentity,
  walletCommandIdentity,
} from "./wallet-command-identity.ts";
import type { WalletRuntimeInvariantError } from "./wallet-errors.ts";
import {
  makeScopedWalletModalOpening,
  WalletModal,
  type WalletModalOpening,
} from "./wallet-modal.ts";
import { WalletService } from "./wallet-service.ts";

/** The wallet's chain selection: a switch in flight or the last that failed. */
export const WalletChainSelectionState = Schema.Struct({
  pendingChainId: Schema.optional(Schema.Number),
  failedChainId: Schema.optional(Schema.Number),
});

type Selection = typeof WalletChainSelectionState.Type;
type Request = Readonly<{ intent: "Picker" | "Recovery"; chainId: number }>;

const makeWalletChainSelection = Effect.fn("makeWalletChainSelection")(
  function* () {
    const wallet = yield* WalletService;
    const modal = yield* WalletModal;
    const operations = yield* makeScopedSerialOperations();
    // The wallet switches one chain at a time; a selection made while one is
    // in flight is dropped.
    const switchPermit = yield* Semaphore.make(1);
    const attempt = yield* SubscriptionRef.make<{
      readonly opening: WalletModalOpening;
      readonly owner: WalletCommandIdentity;
      readonly selection: Selection;
    } | null>(null);
    const currentSelection: Effect.Effect<
      Selection,
      WalletRuntimeInvariantError
    > = Effect.gen(function* () {
      const current = yield* SubscriptionRef.get(attempt);
      if (!current) return {};
      const { connection } = yield* wallet.state;
      return sameWalletCommandIdentity(
        current.owner,
        walletCommandIdentity(connection)
      )
        ? current.selection
        : {};
    });

    const selectIn = (
      opening: WalletModalOpening,
      { intent, chainId }: Request,
      onSwitched: Effect.Effect<void>
    ) =>
      operations
        .run(
          opening.run(
            Effect.gen(function* () {
              const owner = walletCommandIdentity(
                (yield* wallet.state).connection
              );
              yield* SubscriptionRef.set(attempt, {
                opening,
                owner,
                selection: { pendingChainId: chainId },
              });
              yield* opening.onEnd(
                SubscriptionRef.update(attempt, (current) =>
                  current?.opening === opening ? null : current
                )
              );
              return yield* wallet
                .selectNetwork({ intent, chainId, expected: owner })
                .pipe(
                  Effect.matchEffect({
                    onFailure: () =>
                      SubscriptionRef.set(attempt, {
                        opening,
                        owner,
                        selection: { failedChainId: chainId },
                      }).pipe(Effect.as("Failed" as const)),
                    onSuccess: (changed) =>
                      SubscriptionRef.set(attempt, null).pipe(
                        Effect.andThen(changed ? onSwitched : Effect.void),
                        Effect.as("Done" as const)
                      ),
                  })
                );
            })
          )
        )
        .pipe(switchPermit.withPermitsIfAvailable(1));

    return {
      selection: Stream.merge(
        SubscriptionRef.changes(attempt),
        wallet.states
      ).pipe(Stream.mapEffect(() => currentSelection)),
      /** Only a selection owned by the header opening may close it. */
      select: Effect.fn("WalletChainSelection.select")(function* (
        chainId: number
      ) {
        const opening = yield* modal.chainOpen.opening;
        yield* selectIn(
          opening,
          { intent: "Picker", chainId },
          modal.closeChain
        );
      }),
      /** A local picker or direct recovery owns its selection until interrupted.
       * Retain any failure until then, without holding the switch permit. */
      selectScoped: (request: Request) =>
        Effect.scoped(
          Effect.gen(function* () {
            const opening = yield* makeScopedWalletModalOpening;
            const outcome = yield* selectIn(opening, request, Effect.void);
            if (Option.contains(outcome, "Failed")) return yield* Effect.never;
          })
        ),
    } as const;
  }
);

export class WalletChainSelection extends Context.Service<WalletChainSelection>()(
  "@stakekit/widget/services/wallet/wallet-chain-selection/WalletChainSelection",
  { make: makeWalletChainSelection() }
) {
  static readonly layer = Layer.effect(
    WalletChainSelection,
    WalletChainSelection.make
  );
}
