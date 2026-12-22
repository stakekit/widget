import type { Html } from "effect/ui/html";
/**
 * How Activity shows an action wherever it lists it: its avatar, its title
 * in words, its status called out, and the row of the list.
 */
import type { TFunction } from "i18next";

import type { Token } from "../../../domain/token/token.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import {
  Box,
  type FixedIconName,
  IconAvatar,
  ListRow,
  TokenAvatar,
} from "../../../ui/index.ts";
import { tokenLogo } from "../../widget-instance/index.ts";
import { resolveYieldSummaryView } from "../../yield-summary/index.ts";
import {
  type ActivityActionTitle,
  type ActivityDirection,
  type ActivityPresentationTime,
  type ActivityStatusLabel,
  projectActivityActionListItem,
} from "../model/activity-action-list-item.ts";
import type { ActivityActionItem } from "../model/activity-action.ts";
import type { ExternalProgressById } from "../model/external-requests.ts";

const DIRECTION_ICON: Record<ActivityDirection, FixedIconName> = {
  deposit: "ArrowUpIcon",
  neutral: "MinusIcon",
  rewards: "GiftIcon",
  withdraw: "ArrowDownIcon",
};

/**
 * An action's token with what the action did as its badge, where a token's
 * avatar shows its network; with no known token, what it did alone.
 */
export const ActivityAvatar = <M>(
  h: Html.H<M>,
  {
    configuration,
    direction,
    key,
    size = "md",
    token,
  }: Readonly<{
    configuration: WidgetConfig;
    direction: ActivityDirection;
    /** Tells sibling avatars of one token apart, such as the list's rows. */
    key: string;
    size?: "md" | "lg";
    token: Token | null;
  }>
) => {
  if (token === null) {
    return IconAvatar(h, { icon: DIRECTION_ICON[direction], size });
  }
  const { name, src } = tokenLogo(configuration, token, { badge: "none" });
  return TokenAvatar(h, {
    key,
    name,
    src,
    badgeIcon: DIRECTION_ICON[direction],
    size,
  });
};

/** A status called out on a list row or the receipt's head. */
type ActivityStatusCallout = Readonly<{
  tone: "neutral" | "warning" | "danger" | "info";
  icon: FixedIconName;
}>;

type ActivityStatusLook = Readonly<{
  /**
   * How a row and the receipt's head call the status out. A completed action
   * is the expected outcome, so it is not called out.
   */
  callout: ActivityStatusCallout | null;
  /** The status's tone where the receipt's facts state it. */
  factTone: "default" | "warning" | "danger";
}>;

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
// Like a cancellation, declining a request is not an error or a risk.
const neutral: ActivityStatusLook = {
  callout: { tone: "neutral", icon: "MinusIcon" },
  factTone: "default",
};

/** How each status reads wherever Activity shows it. */
export const activityStatusLook: Readonly<
  Record<ActivityStatusLabel, ActivityStatusLook>
> = {
  awaiting_settlement: pending,
  // Cancelling is not an error or a risk, so it reads neutral.
  canceled: neutral,
  completed: { callout: null, factTone: "default" },
  created: pending,
  expired: warning,
  failed,
  in_progress: pending,
  processing: pending,
  stale: warning,
  awaiting_approval: {
    callout: { tone: "info", icon: "ClockIcon" },
    factTone: "default",
  },
  awaiting_broadcast: pending,
  ready_to_continue: {
    callout: { tone: "info", icon: "ChevronRightIcon" },
    factTone: "default",
  },
  request_cancelled: neutral,
  request_expired: warning,
  request_failed: failed,
  request_rejected: failed,
};

/** The status a row or the receipt's head calls out, with its text. */
export const statusCallout = (
  t: TFunction,
  status: ActivityStatusLabel | null
) => {
  const callout = status === null ? null : activityStatusLook[status].callout;
  return callout === null || status === null
    ? null
    : { ...callout, text: t(`activity.status.${status}`) };
};

/** An action's title in words, naming its token when it is known. */
export const activityTitle = (t: TFunction, title: ActivityActionTitle) => {
  switch (title._tag) {
    case "borrow": {
      const group = title.completed ? "borrow" : "borrow_in_progress";
      return title.tokenSymbol
        ? t(`activity.item.${group}.${title.action}`, {
            token: title.tokenSymbol,
          })
        : t(`activity.item.${group}.${title.action}_without_token`);
    }
    case "rewards":
      return t("activity.item.rewards");
    case "generic":
      return title.tokenSymbol
        ? t("activity.item.generic", {
            action: title.actionLabel,
            token: title.tokenSymbol,
          })
        : t("activity.item.generic_without_token", {
            action: title.actionLabel,
          });
    default:
      return title.tokenSymbol
        ? t(`activity.item.${title._tag}`, { token: title.tokenSymbol })
        : t(`activity.item.${title._tag}_without_token`);
  }
};

/**
 * An action on two lines, under the header of its day: its token badged with
 * what it did, what happened beside its amount, then who ran it and its
 * status unless it completed, beside when: how long ago within a day, its
 * time of day after that. An action that failed or was canceled strikes its
 * amount, which never moved, and says when it ended. Its full date and time
 * are the receipt's. An amount whose token is unknown shows in USD, never as
 * a bare number.
 */
export const ActionRow = <M>(
  h: Html.H<M>,
  {
    action,
    configuration,
    externalProgress,
    locale,
    presentationTime,
    selected,
    t,
    onPress,
  }: Readonly<{
    action: ActivityActionItem;
    configuration: WidgetConfig;
    /** The host's progress on the wallet's External Requests. */
    externalProgress: ExternalProgressById;
    locale: string;
    presentationTime: ActivityPresentationTime | null;
    /**
     * Whether the row's details show beside the list; undefined where the row
     * opens a page.
     */
    selected: boolean | undefined;
    t: TFunction;
    onPress: M;
  }>
) => {
  const row = projectActivityActionListItem({
    action,
    externalProgress,
    locale,
    presentationTime,
  });
  const providers =
    action._tag === "yield"
      ? (resolveYieldSummaryView({
          validators: action.validatorsData,
          yield: action.yieldData,
        }).providers ?? [])
      : [];
  const [firstProvider] = providers;
  const subtitle = (() => {
    if (!firstProvider) return undefined;
    const providerName = firstProvider.name ?? firstProvider.address;
    return providers.length === 1
      ? t("positions.via", { providerName })
      : t("positions.via_more", { providerName, count: providers.length - 1 });
  })();
  const time = (() => {
    switch (row.time?.unit) {
      case undefined:
        return "";
      case "now":
        return t("activity.time.now");
      case "minutes":
        return t("activity.time.minutes_ago", { count: row.time.value });
      case "hours":
        return t("activity.time.hours_ago", { count: row.time.value });
      case "clock":
        return row.time.label;
    }
  })();
  const status = statusCallout(t, row.statusLabel);
  const when =
    row.voided && time !== "" ? t("activity.time.ended", { time }) : time;
  // Amounts stay neutral: green is for positive rates and claimable amounts.
  return Box(h, { paddingBlock: 4, width: "full" }).children(
    ListRow(h, {
      leading: ActivityAvatar(h, {
        key: `${action._tag}:${action.actionData.id}`,
        configuration,
        direction: row.direction,
        token: row.token,
      }),
      title: activityTitle(t, row.title),
      subtitle,
      status: status ?? undefined,
      value: row.amountText ?? undefined,
      valueStruck: row.amountText !== null && row.voided,
      subvalue: when === "" ? undefined : when,
      onPress,
      ...(selected === undefined ? {} : { selected }),
      testId: selected ? "activity-list-item-selected" : "activity-list-item",
    })
  );
};
