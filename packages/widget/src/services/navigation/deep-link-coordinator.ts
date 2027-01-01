import { Context, Effect, Layer, Ref, Stream } from "effect";

import type { YieldPendingActionType } from "../../domain/earn/action-models.ts";
import type {
  ValidatorAddress,
  YieldId,
} from "../../domain/identity/identifiers.ts";
import type { BalanceDataKey } from "../../domain/portfolio/positions.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  walletScopeOwnerKey,
} from "../../domain/wallet/wallet-scope.ts";
import { compositeKey } from "../../shared/lib/composite-key.ts";

/** What a pending-action deep link asks for, for its Wallet Scope Owner. */
type PendingActionIntent = Readonly<{
  address: WalletScopeKey["address"];
  network: WalletScopeKey["network"];
  pendingAction: YieldPendingActionType;
  validator: ValidatorAddress | null;
  yieldId: YieldId;
}>;

/**
 * What the Widget Instance shows when the coordinator looks: whether the
 * API is under maintenance, whether the mount animation is done (`ready`),
 * the connected wallet, the pending action a deep link resolved to and the
 * position a position-only link leads to, once the wallet can hold it.
 * `Target` is where each leads.
 */
export type DeepLinkObservation<Target> = Readonly<{
  maintenance: boolean;
  ready: boolean;
  /** The connected Wallet Scope; null without one. */
  wallet: WalletScopeKey | null;
  pendingAction: Readonly<{
    intent: PendingActionIntent;
    walletScope: WalletScopeKey;
    target: Target;
  }> | null;
  position: Readonly<{
    /** Null for a link that names only the yield. */
    balanceId: BalanceDataKey | null;
    yieldId: YieldId;
    target: Target;
  }> | null;
}>;

/** A deep link the coordinator reserved: lead to `target`, then `settle`. */
export type DeepLinkClaim<Target> = Readonly<{ key: string; target: Target }>;

type Claims = Readonly<{
  claimed: ReadonlySet<string>;
  reserved: ReadonlySet<string>;
}>;

const pendingActionClaimKey = (intent: PendingActionIntent) => {
  const owner = walletScopeOwnerKey(intent);
  return compositeKey([
    "pending-action",
    owner.address,
    owner.network,
    intent.pendingAction,
    intent.validator,
    intent.yieldId,
  ]);
};

const positionClaimKey = ({
  balanceId,
  yieldId,
}: Readonly<{ balanceId: BalanceDataKey | null; yieldId: YieldId }>) =>
  compositeKey(["position", yieldId, balanceId]);

/**
 * Which deep link an observation leads to, if any: none under maintenance
 * or before the mount animation is done; a position-only link once a
 * wallet is connected; a pending action only for the wallet that owns it.
 */
const linkOf = <Target>(
  observation: DeepLinkObservation<Target>
): DeepLinkClaim<Target> | null => {
  if (observation.maintenance || !observation.ready) return null;
  const { pendingAction, position, wallet } = observation;
  if (position !== null) {
    return wallet === null
      ? null
      : { key: positionClaimKey(position), target: position.target };
  }
  return pendingAction !== null &&
    wallet !== null &&
    sameWalletScopeOwner(wallet, pendingAction.walletScope)
    ? {
        key: pendingActionClaimKey(pendingAction.intent),
        target: pendingAction.target,
      }
    : null;
};

/**
 * Leads a Widget Instance's deep links (spec §7), at most once each per
 * mount: `observe` turns what the instance shows into the links to follow,
 * each reserved until the Layout `settle`s it. A link the Layout could not
 * follow is released, so a later observation leads to it again.
 */
export class DeepLinkCoordinator extends Context.Service<
  DeepLinkCoordinator,
  {
    readonly observe: <Target>(
      observations: Stream.Stream<DeepLinkObservation<Target>>
    ) => Stream.Stream<DeepLinkClaim<Target>>;
    readonly settle: (key: string, followed: boolean) => Effect.Effect<void>;
  }
>()(
  "@stakekit/widget/services/navigation/deep-link-coordinator/DeepLinkCoordinator"
) {
  static readonly layer = Layer.effect(
    DeepLinkCoordinator,
    Effect.gen(function* () {
      const claims = yield* Ref.make<Claims>({
        claimed: new Set(),
        reserved: new Set(),
      });
      const reserve = (key: string) =>
        Ref.modify(claims, (current) =>
          current.claimed.has(key) || current.reserved.has(key)
            ? [false, current]
            : [
                true,
                { ...current, reserved: new Set(current.reserved).add(key) },
              ]
        );
      return DeepLinkCoordinator.of({
        observe: (observations) =>
          observations.pipe(
            Stream.mapEffect((observation) => {
              const link = linkOf(observation);
              return link === null
                ? Effect.succeed([])
                : Effect.map(reserve(link.key), (reserved) =>
                    reserved ? [link] : []
                  );
            }),
            Stream.flattenIterable
          ),
        settle: (key, followed) =>
          Ref.update(claims, (current) => {
            const reserved = new Set(current.reserved);
            reserved.delete(key);
            return {
              claimed: followed
                ? new Set(current.claimed).add(key)
                : current.claimed,
              reserved,
            };
          }),
      });
    })
  );
}
