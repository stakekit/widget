import {
  Context,
  Effect,
  Fiber,
  FiberHandle,
  Layer,
  Option,
  Schema,
  Semaphore,
  Stream,
  SubscriptionRef,
} from "effect";

import { addressIdentity } from "../../domain/identity/identifiers.ts";
import {
  isEvmWalletNetwork,
  WalletRoutingId,
} from "../../domain/wallet/network.ts";
import { makeScopedSerialOperations } from "../../shared/effect/scoped-serial-operations.ts";
import {
  type WalletCommandIdentity,
  walletCommandIdentity,
} from "./wallet-command-identity.ts";
import { accountFollowsNetwork } from "./wallet-connectors.ts";
import type { WalletRuntimeInvariantError } from "./wallet-errors.ts";
import {
  makeScopedWalletModalOpening,
  WalletModal,
  type WalletModalOpening,
} from "./wallet-modal.ts";
import { WalletService } from "./wallet-service.ts";
import type { NormalizedWalletState } from "./wallet-state.ts";

/** The wallet's chain selection: a switch in flight or the last that failed. */
export const WalletChainSelectionState = Schema.Struct({
  pendingChainId: Schema.optional(WalletRoutingId),
  failedChainId: Schema.optional(WalletRoutingId),
});

type Selection = typeof WalletChainSelectionState.Type;
type Request = Readonly<{
  intent: "Picker" | "Recovery";
  chainId: WalletRoutingId;
}>;

/** One selection, from the wallet it was made for to its network. */
type Attempt = Readonly<{
  opening: WalletModalOpening;
  owner: WalletCommandIdentity;
  chainId: WalletRoutingId;
  /**
   * A picker's choice of a Ledger network without an account adds one,
   * which can change the address as well as the network.
   */
  addsAccount: boolean;
  /** The host may bring another account with the network. */
  changesAccount: boolean;
  failed: boolean;
}>;

/** `Arrived`: on the chosen network; `Stale`: another wallet or account. */
type Settlement = "Waiting" | "Arrived" | "Stale";

/**
 * Whether the two identities can be one account on two networks: outside EVM,
 * a wallet's address belongs to its network and changes with it.
 */
const addressFollowsNetwork = (
  owner: WalletCommandIdentity,
  now: WalletCommandIdentity
) =>
  owner.network !== null &&
  now.network !== null &&
  owner.network !== now.network &&
  !(isEvmWalletNetwork(owner.network) && isEvmWalletNetwork(now.network));

const settlementOf = (
  { owner, chainId, addsAccount, changesAccount }: Attempt,
  connection: NormalizedWalletState
): Settlement => {
  // Reconnecting, such as across a network change, decides nothing yet.
  if (connection.status === "connecting") return "Waiting";
  const now = walletCommandIdentity(connection);
  if (
    now.status === "disconnected" ||
    now.connectorUid !== owner.connectorUid
  ) {
    return "Stale";
  }
  const arrived = now.status === "connected" && now.chainId === chainId;
  const sameAccount =
    addsAccount ||
    changesAccount ||
    (owner.address !== null &&
      now.address !== null &&
      addressIdentity(owner.address) === addressIdentity(now.address)) ||
    (arrived && addressFollowsNetwork(owner, now));
  if (!sameAccount) return "Stale";
  return arrived ? "Arrived" : "Waiting";
};

const makeWalletChainSelection = Effect.fn("makeWalletChainSelection")(
  function* () {
    const wallet = yield* WalletService;
    const modal = yield* WalletModal;
    const operations = yield* makeScopedSerialOperations();
    // The wallet switches one chain at a time; a selection made while one is
    // in flight is dropped.
    const switchPermit = yield* Semaphore.make(1);
    const lateArrival = yield* FiberHandle.make<
      void,
      WalletRuntimeInvariantError
    >();
    const attempt = yield* SubscriptionRef.make<Attempt | null>(null);
    const currentSelection: Effect.Effect<
      Selection,
      WalletRuntimeInvariantError
    > = Effect.gen(function* () {
      const current = yield* SubscriptionRef.get(attempt);
      if (!current) return {};
      const { connection } = yield* wallet.state;
      if (settlementOf(current, connection) !== "Waiting") return {};
      return current.failed
        ? { failedChainId: current.chainId }
        : { pendingChainId: current.chainId };
    });
    const clear = SubscriptionRef.set(attempt, null);
    const settlement = (current: Attempt) =>
      wallet.states.pipe(
        Stream.map(({ connection }) => settlementOf(current, connection)),
        Stream.filter((result) => result !== "Waiting"),
        Stream.runHead,
        Effect.map(Option.getOrElse(() => "Stale" as const))
      );

    /**
     * The wallet may publish its new network before or after the connector
     * answers. Only Wallet State confirms the switch. After an answer, bound
     * the wait for the state change so the user can retry a silent failure.
     */
    const attemptSwitch = (
      opening: WalletModalOpening,
      { intent, chainId }: Request,
      onSwitched: Effect.Effect<void>
    ) =>
      Effect.gen(function* () {
        yield* FiberHandle.clear(lateArrival);
        const { connection, ledger } = yield* wallet.state;
        const current: Attempt = {
          opening,
          owner: walletCommandIdentity(connection),
          chainId,
          addsAccount:
            intent === "Picker" &&
            ledger.disabledChains.some(({ id }) => id === chainId),
          changesAccount: accountFollowsNetwork(connection.connector),
          failed: false,
        };
        yield* SubscriptionRef.set(attempt, current);
        yield* opening.onEnd(
          SubscriptionRef.update(attempt, (latest) =>
            latest?.opening === opening ? null : latest
          )
        );
        // Bind the request itself to the opening: closing it must interrupt
        // the connector immediately, not after the race's child fibers unwind.
        const request = opening.run(
          wallet.selectNetwork({ intent, chainId, expected: current.owner })
        );
        const outcome = yield* Effect.raceFirst(
          request.pipe(
            Effect.matchEffect({
              onFailure: () => Effect.succeed("Failed" as const),
              onSuccess: (changed) =>
                !changed && current.addsAccount
                  ? Effect.succeed("Unchanged" as const)
                  : Effect.sleep("5 seconds").pipe(
                      Effect.as("Failed" as const)
                    ),
            })
          ),
          settlement(current)
        );
        if (outcome !== "Failed") {
          yield* clear;
          if (outcome === "Arrived") yield* onSwitched;
          return null;
        }

        // A connector can reject before the network event arrives. Release
        // the switch permit for retry, but keep listening until this opening
        // closes, another selection takes over, or the wallet settles.
        yield* SubscriptionRef.set(attempt, { ...current, failed: true });
        return yield* FiberHandle.run(
          lateArrival,
          opening.run(
            settlement(current).pipe(
              Effect.flatMap((result) =>
                result === "Arrived"
                  ? clear.pipe(Effect.andThen(onSwitched))
                  : clear
              )
            )
          )
        );
      });

    const selectIn = (
      opening: WalletModalOpening,
      request: Request,
      onSwitched: Effect.Effect<void>
    ) =>
      operations
        .run(opening.run(attemptSwitch(opening, request, onSwitched)))
        .pipe(
          switchPermit.withPermitsIfAvailable(1),
          Effect.map(Option.getOrNull)
        );

    return {
      selection: Stream.merge(
        SubscriptionRef.changes(attempt),
        wallet.states
      ).pipe(Stream.mapEffect(() => currentSelection)),
      /** Only a selection owned by the header opening may close it. */
      select: Effect.fn("WalletChainSelection.select")(function* (
        chainId: WalletRoutingId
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
            const watcher = yield* selectIn(opening, request, Effect.void);
            if (watcher) yield* Fiber.join(watcher);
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
