import type { Html } from "effect/ui/html";

import type { WidgetLayout } from "../services/config/widget-config-model.ts";
import type { Translator } from "../services/translation/widget-translation.ts";
import {
  EmptyState,
  ErrorState,
  type FixedIconName,
  WidgetFrame,
} from "../ui/index.ts";

/**
 * A full-widget notice in the Widget's frame, in place of the Layout: a
 * spot, a title, what happened and, when the user can resolve it, an action,
 * centered in the frame. A `failure` is announced and drawn in the danger
 * tone. It renders without a Widget Instance too: the copy comes from the
 * translator it is given, the frame's width from the Layout when known.
 */
export const ShellNotice = <M>(
  h: Html.H<M>,
  {
    translator: { t },
    layout,
    testId,
    icon,
    title,
    description,
    action,
    failure = false,
  }: Readonly<{
    translator: Translator;
    layout?: WidgetLayout | undefined;
    testId: string;
    icon: FixedIconName;
    title: string;
    description: string;
    action?: Readonly<{ label: string; onPress: NoInfer<M> }> | undefined;
    failure?: boolean;
  }>
) =>
  WidgetFrame(h, {
    width: layout === "Dashboard" ? "wide" : "narrow",
    layout,
    poweredByLabel: t("shared.powered_by_label"),
    brandName: t("shared.stake_kit"),
    page: (failure ? ErrorState : EmptyState)(h, {
      testId,
      size: "lg",
      fill: true,
      as: "h2",
      icon,
      title,
      body: description,
      action,
    }),
  });

/**
 * The widget-unavailable notice: the initial Host Configuration was rejected,
 * or the Widget Instance failed. With `retry` it offers another start.
 */
export const unavailableNotice = <M>(
  h: Html.H<M>,
  {
    translator,
    layout,
    retry,
  }: Readonly<{
    translator: Translator;
    layout?: WidgetLayout | undefined;
    retry?: NoInfer<M> | undefined;
  }>
) =>
  ShellNotice(h, {
    translator,
    layout,
    testId: "widget-unavailable",
    failure: true,
    icon: "WarningIcon",
    title: translator.t("help_modals.widget_unavailable.title"),
    description: translator.t(
      retry === undefined
        ? "help_modals.widget_unavailable.description"
        : "help_modals.widget_unavailable.try_again_description"
    ),
    action:
      retry === undefined
        ? undefined
        : { label: translator.t("shared.retry"), onPress: retry },
  });
