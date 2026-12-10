import { type ActivityTarget, activityTargetOf } from "./activity-action.ts";
import type { ActivityPageView } from "./page-view.ts";

/**
 * The action Activity selects while no route names one: the first row of
 * the feed on screen, Yield or Borrow, so a background refetch never blanks
 * it. "loading" while the feed has no rows yet; null when it holds none.
 */
export const resolveDefaultSelection = (
  view: ActivityPageView
): ActivityTarget | "loading" | null => {
  if (view.status !== "ready") {
    return view.status === "empty" ? null : "loading";
  }
  const first = view.actions[0];
  return first ? activityTargetOf(first) : null;
};

/**
 * The feed row shown selected: the action a route names, else, where the
 * list selects one by default, its newest once it loaded.
 */
export const resolveActivityHighlight = ({
  selected,
  selectsNewest,
  view,
}: Readonly<{
  selected: ActivityTarget | null;
  selectsNewest: boolean;
  view: ActivityPageView;
}>): ActivityTarget | null => {
  if (selected !== null || !selectsNewest) return selected;
  const fallback = resolveDefaultSelection(view);
  return fallback === "loading" ? null : fallback;
};
