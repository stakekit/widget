import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";

import { Button } from "../components/button";
import { Card } from "../components/card";
import type { HostHook } from "../host-hook";
import { Stack } from "../primitives/stack";
import { Text } from "../primitives/text";
import { space } from "../tokens/space.stylex";

/** A button of an action card: its label names the verb, such as "Claim". */
type ActionCardAction = {
  readonly label: string;
  readonly onClick: () => void;
  /** The screen's call to action: the button fills. One per screen. */
  readonly primary?: boolean;
  /** Set when the button opens the card's content, such as an amount. */
  readonly expanded?: boolean;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly testId?: string | undefined;
  readonly hostHook?: HostHook | undefined;
};

type ActionCardProps = {
  /** What the card is about, over its title, such as "Rewards". */
  readonly label?: string;
  /**
   * The card's figure or summary, such as "1.335 POL" or "84.95 USDC
   * outstanding"; `Text.Strong` marks its figure.
   */
  readonly title: ReactNode;
  /** Context under the title, such as what the action returns. */
  readonly description?: ReactNode;
  /** The buttons beside the title, in order. */
  readonly actions?: ReadonlyArray<ActionCardAction>;
  /**
   * Rows under the title, each with its own button: the same action offered
   * several times, such as one withdrawal per stake account.
   */
  readonly items?: ReadonlyArray<{
    readonly key: string;
    readonly title: ReactNode;
    readonly action: ActionCardAction;
  }>;
  /**
   * The screen leads with this card: `accent` for its call to action, such as
   * a withdrawal that is ready, `warning` for an action the position needs
   * because something is wrong, such as moving off a jailed validator.
   */
  readonly tone?: "accent" | "warning";
  /** What a button opened, such as the amount its action takes. */
  readonly children?: ReactNode;
  /** Renders as the card's `data-testid`. */
  readonly testId?: string | undefined;
};

const ActionButton = ({ action }: { readonly action: ActionCardAction }) => (
  <Button
    size="sm"
    variant={action.primary ? "primary" : "soft"}
    onClick={action.onClick}
    loading={action.loading ?? false}
    disabled={action.disabled ?? false}
    testId={action.testId}
    hostHook={action.hostHook}
    {...(action.expanded === undefined
      ? {}
      : { "aria-expanded": action.expanded })}
  >
    {action.label}
  </Button>
);

/**
 * What a position offers on one of its balances, as a summary beside the
 * buttons that run it, such as a position's Claim and Restake or a borrow
 * position's Repay: a filled card, a muted label over the figure, the text
 * wrapping beside small soft buttons that keep their row at every width. An
 * action offered several times is a row of its own under the title. With a
 * `tone` the card tints as the screen's lead. Sibling action cards stack 8px
 * apart.
 */
export const ActionCard = ({
  label,
  title,
  description,
  actions = [],
  items = [],
  tone,
  children,
  testId,
}: ActionCardProps) => (
  <Card padding={16} tone={tone ?? "neutral"} testId={testId}>
    <Stack gap={12}>
      <Stack direction="row" align="center" justify="between" gap={12}>
        <Stack gap={4} grow>
          {label !== undefined && (
            <Text variant="caption" tone="muted">
              {label}
            </Text>
          )}
          <Text numeric breakAnywhere>
            {title}
          </Text>
          {description !== undefined && (
            <Text variant="caption" tone="muted">
              {description}
            </Text>
          )}
        </Stack>
        {actions.length > 0 && (
          // The buttons keep their width; the title wraps beside them.
          <div {...stylex.props(styles.buttons)}>
            {actions.map((action) => (
              <ActionButton key={action.label} action={action} />
            ))}
          </div>
        )}
      </Stack>
      {items.map((item) => (
        <Stack
          key={item.key}
          direction="row"
          align="center"
          justify="between"
          gap={12}
        >
          <Text numeric breakAnywhere>
            {item.title}
          </Text>
          <ActionButton action={item.action} />
        </Stack>
      ))}
      {children}
    </Stack>
  </Card>
);

const styles = stylex.create({
  buttons: {
    gap: space[8],
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
  },
});
