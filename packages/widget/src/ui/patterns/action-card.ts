import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Button } from "../components/button.ts";
import { Card } from "../components/card.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { controlHeight, hitArea } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";

/** A button of an action card: its label names the verb, such as "Claim". */
type ActionCardAction<M> = Readonly<{
  label: string;
  onPress: NoInfer<M>;
  onIntent?: NoInfer<M> | undefined;
  /** The key of a picker opened by this action. */
  pickerKey?: string | undefined;
  /** The screen's call to action: the button fills. One per screen. */
  primary?: boolean | undefined;
  /** Set when the button opens the card's content, such as an amount. */
  expanded?: boolean | undefined;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
  testId?: string | undefined;
}>;

const actionButton = <M>(h: Html.H<M>, action: ActionCardAction<M>) =>
  Button(h, {
    size: "sm",
    variant: action.primary === true ? "primary" : "soft",
    label: action.label,
    onPress: action.onPress,
    onIntent: action.onIntent,
    pickerKey: action.pickerKey,
    loading: action.loading ?? false,
    disabled: action.disabled ?? false,
    testId: action.testId,
  }).attr(
    "aria-expanded",
    action.expanded === undefined ? undefined : `${action.expanded}`
  );

/**
 * What a position offers on one of its balances, as a summary beside the
 * buttons that run it, such as a position's Claim and Restake or a borrow
 * position's Repay: a filled card, a muted label over the figure. The buttons
 * move below the figure together before wrapping onto separate lines. An
 * action offered several times is a row of its own under the title. With a
 * `tone` the card tints as the screen's lead. Sibling action cards stack 8px
 * apart. Returns the card's builder: `children` are what a button opened,
 * such as the amount its action takes.
 */
export const ActionCard = <M>(
  h: Html.H<M>,
  {
    label,
    title,
    description,
    actions = [],
    items = [],
    tone,
    content,
    testId,
  }: Readonly<{
    /** What the card is about, over its title, such as "Rewards". */
    label?: string | undefined;
    /**
     * The card's figure or summary, such as "1.335 POL" or "84.95 USDC
     * outstanding"; `TextStrong` marks its figure.
     */
    title: View.Input<M>;
    /** Context under the title, such as what the action returns. */
    description?: View.Input<M>;
    /** The buttons beside the title, in order. */
    actions?: ReadonlyArray<ActionCardAction<M>>;
    /**
     * Rows under the title, each with its own button: the same action
     * offered several times, such as one withdrawal per stake account.
     */
    items?: ReadonlyArray<
      Readonly<{
        key: string;
        title: View.Input<M>;
        action: ActionCardAction<M>;
      }>
    >;
    /**
     * The screen leads with this card: `accent` for its call to action, such
     * as a withdrawal that is ready, `warning` for an action the position
     * needs because something is wrong, such as moving off a jailed
     * validator.
     */
    tone?: "accent" | "warning" | undefined;
    /** What a button opened, such as the amount its action takes. */
    content?: View.Input<M>;
    /** Renders as the card's `data-testid`. */
    testId?: string | undefined;
  }>
) =>
  Card(h, { padding: 16, tone: tone ?? "neutral", testId }).children(
    Stack(h, { gap: 12 }).children(
      Stack(h, {
        direction: "row",
        align: "center",
        wrap: true,
        gap: 12,
      }).children(
        Stack(h, { gap: 4 })
          .pipe(sx(styles.summary))
          .children(
            label !== undefined &&
              Text(h, { variant: "caption", tone: "muted" }).children(label),
            Text(h, { numeric: true, breakAnywhere: true }).children(title),
            description !== undefined &&
              Text(h, { variant: "caption", tone: "muted" }).children(
                description
              )
          ),
        actions.length > 0 &&
          h.div
            .pipe(sx(styles.buttons))
            .children(
              ...actions.map((action) =>
                actionButton(h, action)
                  .key(action.label)
                  .pipe(sx(styles.button))
              )
            )
      ),
      ...items.map((item) =>
        Stack(h, {
          direction: "row",
          align: "center",
          justify: "between",
          gap: 12,
        })
          .key(item.key)
          .children(
            Text(h, { numeric: true, breakAnywhere: true }).children(
              item.title
            ),
            actionButton(h, item.action)
          )
      ),
      content
    )
  );

const styles = stylex.create({
  // Give the summary virtually all spare space while inline. On its own
  // line the button group gets all of it, shared between its actions.
  summary: { flexGrow: 999 },
  buttons: {
    columnGap: space[8],
    display: "flex",
    flexGrow: 1,
    flexWrap: "wrap",
    // Leave room for both buttons' touch targets, even in shorter themes.
    rowGap: `max(${space[8]}, ${hitArea.coarse} - ${controlHeight.sm})`,
    minWidth: 0,
  },
  button: { flexGrow: 1 },
});
