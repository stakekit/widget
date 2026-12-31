import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Spot } from "../artwork/spot.ts";
import { Button } from "../components/button.ts";
import type { FixedIconName } from "../icons/glyphs.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { containerWidth } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";

/** A way out of a state, such as "Try again". */
type StateAction<M> = Readonly<{
  label: string;
  onPress: NoInfer<M>;
  loading?: boolean | undefined;
}>;

/** The options `EmptyState` and `ErrorState` share. */
export type StateMessageOptions<M> = Readonly<{
  /** The icon over the title. */
  icon?: FixedIconName;
  title: string;
  /** The heading level the page's outline needs. */
  as?: "h2" | "h3" | "h4";
  /** What happened and what to do about it. */
  body?: string | ReadonlyArray<View.Content<M> | string> | undefined;
  /** The button that resolves it, such as "Try again" or "Start earning". */
  action?: StateAction<M> | undefined;
  /** A second, quieter way out, under the action. */
  secondaryAction?: StateAction<M> | undefined;
  /**
   * `md` heads a page section, such as a list that failed to load; `lg`
   * fills the Widget or a dialog, with a larger spot and title.
   */
  size?: "md" | "lg";
  /**
   * Takes the space left in its column and centers in it, so a short state
   * keeps the place of the content it stands in for.
   */
  fill?: boolean;
  /** Renders as the root's `data-testid`. */
  testId?: string | undefined;
}>;

/**
 * A centered spot, title, body and up to two actions, for empty and error
 * states. Its prose keeps a readable measure however wide the column.
 */
const StateMessage = <M>(
  h: Html.H<M>,
  {
    icon,
    title,
    as = "h3",
    body,
    action,
    secondaryAction,
    size = "md",
    fill = false,
    testId,
    tone,
  }: StateMessageOptions<M> & Readonly<{ tone: "neutral" | "danger" }>
) =>
  h.div
    .attrs({
      role: tone === "danger" ? "alert" : undefined,
      "data-testid": testId,
    })
    .pipe(sx([styles.root, fill && styles.fill]))
    .children(
      Spot(h, { icon: icon ?? "InfoIcon", tone, size }),
      h.div.pipe(sx(styles.prose)).children(
        Stack(h, { align: "center", gap: 4 }).children(
          Text(h, {
            variant: size === "lg" ? "title" : "heading",
            as,
          }).children(title),
          body !== undefined &&
            Text(h, { as: "p", tone: "muted" }).children(body)
        )
      ),
      (action !== undefined || secondaryAction !== undefined) &&
        Stack(h, { align: "center", gap: 8 }).children(
          action !== undefined &&
            Button(h, {
              variant: tone === "danger" ? "secondary" : "primary",
              label: action.label,
              onPress: action.onPress,
              loading: action.loading ?? false,
            }),
          secondaryAction !== undefined &&
            Button(h, {
              variant: "ghost",
              label: secondaryAction.label,
              onPress: secondaryAction.onPress,
              loading: secondaryAction.loading ?? false,
            })
        )
    );

/**
 * What shows where a list or page has nothing yet, such as no positions or
 * no search results: a neutral spot, a title, a body and the primary action
 * that fills the space, such as "Start earning" or "Connect wallet".
 */
export const EmptyState = <M>(
  h: Html.H<M>,
  { icon = "SearchIcon", ...options }: StateMessageOptions<M>
) => StateMessage(h, { ...options, icon, tone: "neutral" });

/**
 * What shows where a list or page failed to load, in place of that section
 * only: a danger spot, a title, a body and a secondary action, such as
 * "Try again". It is announced as soon as it shows.
 */
export const ErrorState = <M>(
  h: Html.H<M>,
  { icon = "WarningIcon", ...options }: StateMessageOptions<M>
) => StateMessage(h, { ...options, icon, tone: "danger" });

const styles = stylex.create({
  root: {
    gap: space[16],
    paddingBlock: space[24],
    alignItems: "center",
    display: "flex",
    flexDirection: "column",
    textAlign: "center",
  },
  fill: { flexGrow: 1, justifyContent: "center" },
  prose: { maxWidth: containerWidth.sm, width: "100%" },
});
