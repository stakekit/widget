import { Option, Result } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  preparePendingActionCommand,
  resolvePendingActionAmount,
} from "../../../domain/action/action-command.ts";
import type { YieldPendingActionType } from "../../../domain/earn/action-models.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";
import type {
  EarnYield,
  EarnYieldWithProvider,
} from "../../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import {
  type BalanceDataKey,
  getPositionBalanceDataKey,
} from "../../../domain/portfolio/positions.ts";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";
import type { InitParams } from "../../../services/config/init-params.ts";

/** The init params a deep link is made of. */
type LinkParams = Pick<
  InitParams,
  "balanceId" | "pendingaction" | "validator" | "yieldId"
>;
import type { ManageReviewIntake } from "../../../domain/yield-flow/manage-review-intake.ts";
import type { DeepLinkObservation } from "../../../services/navigation/deep-link-coordinator.ts";
import {
  manageReviewIntake,
  pendingActionNeedsValidatorSelection,
} from "../../position-details/index.ts";
import { findPendingActionDeepLinkTarget } from "./pending-action-deep-link.ts";

/** A position a deep link leads to. */
type LinkedPosition = Readonly<{
  integrationId: YieldId;
  balanceId: BalanceDataKey;
}>;

/**
 * Where a deep link leads: a position's page, that page with a pending
 * action's validator selection open, or the Review of a pending action
 * with its Manage intake.
 */
export type DeepLinkTarget =
  | Readonly<{ _tag: "Position"; position: LinkedPosition }>
  | Readonly<{
      _tag: "ValidatorSelection";
      position: LinkedPosition;
      pendingActionType: YieldPendingActionType;
    }>
  | Readonly<{
      _tag: "ManageReview";
      position: LinkedPosition;
      intake: ManageReviewIntake;
    }>;

/**
 * Where a pending-action deep link leads, once its yield and the wallet's
 * balances in it loaded: the action's validator selection on its position
 * when it needs validators chosen, else its Review. None while the wallet is
 * on another network than the yield, when no balance offers it, or when its
 * command cannot be prepared.
 */
export const pendingActionTarget = ({
  balances,
  initParams,
  integration,
  walletScope,
}: {
  readonly balances: ReadonlyArray<EarnBalance>;
  readonly initParams: LinkParams;
  readonly integration: EarnYieldWithProvider;
  readonly walletScope: WalletScopeKey;
}): DeepLinkTarget | null => {
  const type = initParams.pendingaction;
  if (type === null || integration.network !== walletScope.network) return null;
  const found = findPendingActionDeepLinkTarget({
    balanceId: initParams.balanceId,
    balances,
    pendingActionType: type,
    validator: initParams.validator,
  });
  if (found === null) return null;
  const position = {
    integrationId: integration.id,
    balanceId: getPositionBalanceDataKey(found.balance),
  };
  if (pendingActionNeedsValidatorSelection(found.pendingAction)) {
    return { _tag: "ValidatorSelection", position, pendingActionType: type };
  }
  const prepared = preparePendingActionCommand({
    amount: resolvePendingActionAmount({
      balance: found.balance,
      entered: undefined,
      pendingAction: found.pendingAction,
    }).amount,
    address: walletScope.address,
    additionalAddresses: walletScope.additionalAddresses ?? null,
    integration,
    yieldBalance: found.balance,
    pendingAction: found.pendingAction,
    selectedValidators: [],
  });
  return Result.isSuccess(prepared)
    ? {
        _tag: "ManageReview",
        position,
        intake: manageReviewIntake({
          balance: found.balance,
          network: walletScope.network,
          prepared: prepared.success,
        }),
      }
    : null;
};

type LinkedYield = AsyncResult.AsyncResult<
  Pick<EarnYield, "network">,
  ApiReadError
>;

/**
 * Whether the wallet can hold the position a link leads to: it is on the
 * yield's network. A yield that can't be read holds no link back, as its
 * position's page offers to read it again.
 */
export const isOnYieldNetwork = (
  opportunity: LinkedYield,
  wallet: WalletScopeKey | null
) =>
  Option.match(AsyncResult.value(opportunity), {
    onNone: () => AsyncResult.isFailure(opportunity),
    onSome: ({ network }) => network === wallet?.network,
  });

/**
 * What the coordinator observes (spec §7): maintenance, the mount
 * animation's end, the connected wallet, a position-only link
 * (`yieldId` + `balanceId` without `pendingaction`) once the wallet is on its
 * yield's network, the position a link to a yield the host closes resolved to
 * (`heldBalanceId`), and the pending action a pending-action link resolved to,
 * for the wallet it resolved for.
 */
export const deepLinkObservation = ({
  heldBalanceId,
  initParams,
  maintenance,
  opportunity,
  pendingAction,
  ready,
  wallet,
}: {
  readonly heldBalanceId: BalanceDataKey | null;
  readonly initParams: LinkParams;
  readonly maintenance: boolean;
  /** The yield the link names, as far as it was read. */
  readonly opportunity: LinkedYield;
  /** The resolved pending action, with the wallet it resolved for. */
  readonly pendingAction: Readonly<{
    target: DeepLinkTarget;
    walletScope: WalletScopeKey;
  }> | null;
  readonly ready: boolean;
  readonly wallet: WalletScopeKey | null;
}): DeepLinkObservation<DeepLinkTarget> => {
  const { balanceId, pendingaction, validator, yieldId } = initParams;
  const linkedBalanceId = balanceId ?? heldBalanceId;
  return {
    maintenance,
    ready,
    wallet,
    position:
      yieldId !== null &&
      linkedBalanceId !== null &&
      pendingaction === null &&
      // The held one was read for this wallet, on its network.
      (balanceId === null || isOnYieldNetwork(opportunity, wallet))
        ? {
            balanceId,
            yieldId,
            target: {
              _tag: "Position",
              position: { integrationId: yieldId, balanceId: linkedBalanceId },
            },
          }
        : null,
    pendingAction:
      pendingAction !== null && yieldId !== null && pendingaction !== null
        ? {
            intent: {
              address: pendingAction.walletScope.address,
              network: pendingAction.walletScope.network,
              pendingAction: pendingaction,
              validator,
              yieldId,
            },
            walletScope: pendingAction.walletScope,
            target: pendingAction.target,
          }
        : null,
  };
};
