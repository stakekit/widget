import type { FixedIconName } from "../../../../ui/index";
import type { ActivityStatusLabel } from "../../model/activity-action-list-item";

/** A status called out on a list row or the receipt's head. */
type ActivityStatusCallout = {
  readonly tone: "neutral" | "warning" | "danger" | "info";
  readonly icon: FixedIconName;
};

type ActivityStatusLook = {
  /**
   * How a row and the receipt's head call the status out. A completed action
   * is the expected outcome, so it is not called out.
   */
  readonly callout: ActivityStatusCallout | null;
  /** The status's tone where the receipt's facts state it. */
  readonly factTone: "default" | "warning" | "danger";
};

const pending: ActivityStatusLook = {
  callout: { tone: "info", icon: "HistoryIcon" },
  factTone: "default",
};
const warning: ActivityStatusLook = {
  callout: { tone: "warning", icon: "WarningIcon" },
  factTone: "warning",
};
const failed: ActivityStatusLook = {
  callout: { tone: "danger", icon: "XIcon" },
  factTone: "danger",
};
// Cancelling is not an error or a risk, so it reads neutral.
const neutral: ActivityStatusLook = {
  callout: { tone: "neutral", icon: "MinusIcon" },
  factTone: "default",
};

/** How each status reads wherever Activity shows it. */
export const activityStatusLook: Record<
  ActivityStatusLabel,
  ActivityStatusLook
> = {
  awaiting_approval: {
    callout: { tone: "info", icon: "ClockIcon" },
    factTone: "default",
  },
  awaiting_broadcast: pending,
  awaiting_settlement: pending,
  canceled: neutral,
  completed: { callout: null, factTone: "default" },
  created: pending,
  expired: warning,
  failed,
  in_progress: pending,
  processing: pending,
  ready_to_continue: {
    callout: { tone: "info", icon: "ChevronRightIcon" },
    factTone: "default",
  },
  request_cancelled: neutral,
  request_expired: warning,
  request_failed: failed,
  request_rejected: failed,
  stale: warning,
};

/** The status a row or the receipt's head calls out, with its text. */
export const toActivityStatusCallout = (
  status: ActivityStatusLabel | null,
  text: string | null
): (ActivityStatusCallout & { readonly text: string }) | null => {
  const callout = status ? activityStatusLook[status].callout : null;
  return callout && text ? { ...callout, text } : null;
};
