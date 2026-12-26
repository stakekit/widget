import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Equal } from "effect";
import { createContext, useContext, useState } from "react";
import { Outlet } from "react-router";

import type { ActionTransaction } from "../../../domain/earn/action-models";
import { sameWalletScopeOwner } from "../../../domain/wallet/wallet-scope";
import {
  widgetRoutes,
  widgetYieldFlowRoutes,
} from "../../../services/navigation/widget-routes";
import { Skeleton, Stack } from "../../../ui/index";
import {
  useWidgetRouteMatch,
  useWidgetRoutePrefixMatch,
} from "../../navigation/index";
import { WidgetNavigate } from "../../navigation/views";
import type { TransactionFlowTrail } from "../../transaction-flow/index";
import { walletScopeAtom } from "../../wallet/index";
import { YieldActionContinuationSessionRoute } from "../../yield-transaction-flow/views";
import {
  type ActivityActionItem,
  type ActivitySelectionTarget,
  getActivityActionPath,
  getActivitySelectionTarget,
} from "../model/activity-action";
import {
  parseActivityRouteIntent,
  resolveUnavailableActivitySelection,
} from "../model/selection";
import {
  ActivitySelectionKey,
  activityDetailsViewAtom,
  retryActivityActionRouteAtom,
} from "../state/details";
import {
  ActivityDetailsFailure,
  ActivityDetailsUnavailable,
} from "./activity-details/activity-details-status";
import { useRequestedActivityFilter } from "./use-requested-activity-filter";

/**
 * Where an action's receipt sits: on the page itself, under the shell's back
 * button, or in a pane of its own beside the Activity list.
 */
export type ActivityReceiptPlacement = "page" | "pane";

type ActivityActionRouteValue = Readonly<{
  readonly continuationReady: boolean;
  readonly item: ActivityActionItem;
  readonly receiptPlacement: ActivityReceiptPlacement;
}>;

const ActivityActionRouteContext =
  createContext<ActivityActionRouteValue | null>(null);

export const useActivityActionRoute = (): ActivityActionRouteValue => {
  const value = useContext(ActivityActionRouteContext);
  if (!value) throw new Error("Activity Action route is unavailable.");
  return value;
};

export const ActivityActionRoute = ({
  receiptPlacement,
  selectsDefaultAction,
  source,
  trail,
}: {
  readonly receiptPlacement: ActivityReceiptPlacement;
  readonly selectsDefaultAction: boolean;
  readonly source: ActivitySelectionTarget["source"];
  /** Where a continuation's pages sit, in a Layout that heads them. */
  readonly trail: TransactionFlowTrail | null;
}) => {
  const borrowActionId = useWidgetRoutePrefixMatch(
    widgetRoutes.activityBorrowAction
  )?.actionId;
  const yieldActionId = useWidgetRoutePrefixMatch(
    widgetRoutes.activityAction
  )?.actionId;
  const actionIdParam = source === "borrow" ? borrowActionId : yieldActionId;
  const stepsMatch = useWidgetRouteMatch(
    widgetYieldFlowRoutes.YieldActionContinuation.steps
  );
  const completeMatch = useWidgetRouteMatch(
    widgetYieldFlowRoutes.YieldActionContinuation.complete
  );
  const executionMatch = stepsMatch ?? completeMatch;
  const scope = useAtomValue(walletScopeAtom);
  const filterRequested = useRequestedActivityFilter();
  const parsed = parseActivityRouteIntent({
    actionIdParam,
    allowDefault: selectsDefaultAction,
    source,
  });

  if (!scope) return <ActivityDetailsUnavailable />;
  if (parsed.status === "missing" || parsed.status === "invalid") {
    return <WidgetNavigate replace to={widgetRoutes.activity.build()} />;
  }
  // The default action is the first one the requested filter shows.
  if (filterRequested) return null;

  return (
    <BoundActivityActionRoute
      receiptPlacement={receiptPlacement}
      trail={trail}
      selectionKey={
        new ActivitySelectionKey({
          intent: parsed.intent,
          scope,
          surface: executionMatch ? "execution" : "review",
        })
      }
    />
  );
};

type YieldActionContinuation = Parameters<
  typeof YieldActionContinuationSessionRoute
>[0]["continuation"];

/** What a Continuation mounted from its Review runs, as Review last had it. */
type MountedContinuation = Readonly<{
  readonly continuation: YieldActionContinuation;
  /** Tells one Session from the one a later step replaces it with. */
  readonly epoch: number;
  readonly item: ActivityActionItem;
  readonly nextStep: ActionTransaction | null;
}>;

const isSameStep = (
  left: ActionTransaction | null,
  right: ActionTransaction | null
) =>
  left?.id === right?.id &&
  Equal.equals(left?.unsignedTransaction, right?.unsignedTransaction);

const BoundActivityActionRoute = ({
  receiptPlacement,
  selectionKey,
  trail,
}: {
  readonly receiptPlacement: ActivityReceiptPlacement;
  readonly selectionKey: ActivitySelectionKey;
  readonly trail: TransactionFlowTrail | null;
}) => {
  const result = useAtomValue(activityDetailsViewAtom(selectionKey));
  const retry = useAtomSet(retryActivityActionRouteAtom(selectionKey));
  // The Continuation this route mounted from an action's Review. Its Session
  // lives in this subtree across Review, Steps, and Complete.
  const [mounted, setMounted] = useState<MountedContinuation | null>(null);

  const showContinuation = (
    { continuation, epoch }: MountedContinuation,
    item: ActivityActionItem
  ) => (
    <ActivityActionRouteContext.Provider
      value={{ continuationReady: true, item, receiptPlacement }}
    >
      <YieldActionContinuationSessionRoute
        key={epoch}
        continuation={continuation}
        trail={trail}
      />
    </ActivityActionRouteContext.Provider>
  );

  const { intent, scope, surface } = selectionKey;
  // An Execution runs what Review handed it, whatever the action's reads say
  // meanwhile: it can leave the list, or lose its yield's details.
  if (
    surface === "execution" &&
    mounted &&
    intent._tag === "explicit" &&
    intent.actionId === mounted.item.actionData.id &&
    sameWalletScopeOwner(scope, mounted.item.walletScope)
  ) {
    return showContinuation(mounted, mounted.item);
  }

  if (result.status === "loading") {
    return (
      <Stack aria-busy="true" gap={12}>
        <Skeleton shape="rect" height="lg" />
        <Skeleton shape="rect" height="lg" />
        <Skeleton shape="rect" height="lg" />
      </Stack>
    );
  }
  if (result.status === "failed") {
    return <ActivityDetailsFailure onRetry={() => retry(undefined)} />;
  }
  if (result.status === "unavailable") {
    return resolveUnavailableActivitySelection(intent) === "clear-route" ? (
      <WidgetNavigate replace to={widgetRoutes.activity.build()} />
    ) : (
      <ActivityDetailsUnavailable onRetry={() => retry(undefined)} />
    );
  }

  const { item, nextStep, providersDetails } = result;
  const reviewPath = getActivityActionPath(getActivitySelectionTarget(item));
  // Only the explicit action route spans Review, Steps, and Complete, so it is
  // the one that owns a continuation.
  if (result.canContinue && intent._tag === "default") {
    return <WidgetNavigate replace to={reviewPath} />;
  }
  if (surface === "execution") {
    return <WidgetNavigate replace to={reviewPath} />;
  }
  // Another action drops the continuation; a next step that changed since
  // it was mounted replaces it.
  const current =
    mounted?.item.actionData.id === item.actionData.id ? mounted : null;
  if (
    result.canContinue &&
    item._tag === "yield" &&
    item.yieldData &&
    !(current && isSameStep(current.nextStep, nextStep))
  ) {
    setMounted({
      continuation: {
        action: item.actionData,
        providersDetails,
        selectedValidators: item.validatorsData,
        selectedYield: item.yieldData,
        walletScope: item.walletScope,
      },
      epoch: (mounted?.epoch ?? 0) + 1,
      item,
      nextStep,
    });
    return null;
  }
  if (current !== mounted) {
    setMounted(current);
    return null;
  }
  if (current) return showContinuation(current, item);

  return (
    <ActivityActionRouteContext.Provider
      value={{ continuationReady: false, item, receiptPlacement }}
    >
      <Outlet />
    </ActivityActionRouteContext.Provider>
  );
};
