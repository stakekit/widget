import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema, Stream } from "effect";

import {
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  DeepLinkCoordinator,
  type DeepLinkObservation,
} from "../../../src/services/navigation/deep-link-coordinator.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const otherAddress = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000002"
);
const scope = new WalletScopeKey({ address, network: "ethereum" });
const yieldId = Schema.decodeSync(YieldId)("yield-1");
const balanceId = Schema.decodeSync(BalanceDataKey)("default");

type Observation = DeepLinkObservation<string>;

/** A pending-action link resolved for `owner`, seen by `wallet`. */
const pendingObservation = (
  owner = scope,
  wallet: WalletScopeKey | null = owner
): Observation => ({
  maintenance: false,
  ready: true,
  wallet,
  pendingAction: {
    intent: {
      address: owner.address,
      network: owner.network,
      pendingAction: "CLAIM_REWARDS",
      validator: null,
      yieldId,
    },
    walletScope: owner,
    target: `review:${owner.address}`,
  },
  position: null,
});

const positionObservation: Observation = {
  maintenance: false,
  ready: true,
  wallet: scope,
  pendingAction: null,
  position: { balanceId, yieldId, target: "position" },
};

/**
 * The targets the coordinator leads to over `observations`, each settled
 * as `follows` says (followed by default), in one coordinator's lifetime.
 */
const led = (
  observations: ReadonlyArray<Observation>,
  follows: (target: string, attempt: number) => boolean = () => true
) =>
  Effect.gen(function* () {
    const coordinator = yield* DeepLinkCoordinator;
    const targets: Array<string> = [];
    for (const observation of observations) {
      const claims = yield* Stream.runCollect(
        coordinator.observe(Stream.make(observation))
      );
      for (const claim of claims) {
        targets.push(claim.target);
        yield* coordinator.settle(
          claim.key,
          follows(claim.target, targets.length)
        );
      }
    }
    return targets;
  }).pipe(Effect.provide(DeepLinkCoordinator.layer));

describe("DeepLinkCoordinator", () => {
  it.effect("waits for readiness and leads to a pending action once", () =>
    Effect.gen(function* () {
      const pending = pendingObservation();
      const targets = yield* led([
        { ...pending, ready: false },
        pending,
        { ...pending, ready: false },
        pending,
      ]);
      expect(targets).toEqual([`review:${address}`]);
    })
  );

  it.effect("leads nowhere during maintenance", () =>
    Effect.gen(function* () {
      const targets = yield* led([
        { ...pendingObservation(), maintenance: true },
        { ...positionObservation, maintenance: true },
      ]);
      expect(targets).toEqual([]);
    })
  );

  it.effect("leaves a pending action to the wallet that owns it", () =>
    Effect.gen(function* () {
      const targets = yield* led([
        pendingObservation(
          scope,
          new WalletScopeKey({ address: otherAddress, network: "ethereum" })
        ),
        pendingObservation(scope, null),
      ]);
      expect(targets).toEqual([]);
    })
  );

  it.effect("claims case-distinct non-EVM wallet owners separately", () =>
    Effect.gen(function* () {
      const first = new WalletScopeKey({
        address:
          yield* Schema.decodeEffect(WalletAddress)("CaseSensitiveOwner"),
        network: "solana",
      });
      const second = new WalletScopeKey({
        address:
          yield* Schema.decodeEffect(WalletAddress)("casesensitiveowner"),
        network: "solana",
      });
      const targets = yield* led([
        pendingObservation(first),
        pendingObservation(second),
      ]);
      expect(targets).toEqual([
        `review:${first.address}`,
        `review:${second.address}`,
      ]);
    })
  );

  it.effect("leads to an unfollowed position again on a later look", () =>
    Effect.gen(function* () {
      const targets = yield* led(
        [
          positionObservation,
          { ...positionObservation, ready: false },
          positionObservation,
          positionObservation,
        ],
        (_target, attempt) => attempt > 1
      );
      expect(targets).toEqual(["position", "position"]);
    })
  );

  it.effect("leads to a position only once a wallet is connected", () =>
    Effect.gen(function* () {
      const targets = yield* led([
        { ...positionObservation, wallet: null },
        positionObservation,
      ]);
      expect(targets).toEqual(["position"]);
    })
  );

  it.effect("leads to a position-only link before a pending action", () =>
    Effect.gen(function* () {
      const targets = yield* led([
        { ...pendingObservation(), position: positionObservation.position },
      ]);
      expect(targets).toEqual(["position"]);
    })
  );
});
