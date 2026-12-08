import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { Stack } from "../primitives/stack";
import { Text } from "../primitives/text";
import { ContainerFrame } from "../storybook/container-frame";
import { softControlSetOff } from "../storybook/painted-color";
import { ActionCard } from "./action-card";

const onClaim = fn();
const onRestake = fn();
const onWithdraw = fn();
const onChangeValidator = fn();

const rewardsTitle = (
  <Text as="strong" weight="semibold" tone="success">
    1.335 POL
  </Text>
);

const meta = {
  title: "Patterns/ActionCard",
  component: ActionCard,
  args: {
    label: "Rewards",
    title: rewardsTitle,
    description: "$0.62",
    actions: [{ label: "Claim", onClick: onClaim }],
    testId: "rewards-card",
  },
  render: (args) => (
    <ContainerFrame width={400}>
      <Stack gap={8}>
        <ActionCard {...args} />
        <ActionCard
          title={
            <>
              Ready to withdraw <Text.Strong>1 POL</Text.Strong>
            </>
          }
          description="Unstaked on Nov 3."
          actions={[{ label: "Withdraw", onClick: onWithdraw }]}
          testId="withdraw-card"
        />
      </Stack>
    </ContainerFrame>
  ),
} satisfies Meta<typeof ActionCard>;
export default meta;

type Story = StoryObj<typeof meta>;

const box = (element: Element | null | undefined) => {
  if (element == null) throw new Error("Expected an element.");
  return element.getBoundingClientRect();
};

/** How far a card's content sits in from its right edge: border and padding. */
const contentInset = (card: Element) => {
  const style = getComputedStyle(card);
  return (
    Number.parseFloat(style.borderRightWidth) +
    Number.parseFloat(style.paddingRight)
  );
};

/**
 * Each card's button names its own verb and runs its own action; the button
 * sits at the end of the card's content, on its title's row.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const claim = canvas.getByRole("button", { name: "Claim" });
    const withdraw = canvas.getByRole("button", { name: "Withdraw" });

    await userEvent.click(claim);
    await expect(onClaim).toHaveBeenCalledTimes(1);
    await userEvent.click(withdraw);
    await expect(onWithdraw).toHaveBeenCalledTimes(1);

    for (const [button, card] of [
      [claim, canvas.getByTestId("rewards-card")],
      [withdraw, canvas.getByTestId("withdraw-card")],
    ] as const) {
      await expect(box(card).right - box(button).right).toBe(
        contentInset(card)
      );
    }
    const title = canvas.getByText("1.335 POL");
    await expect(box(claim).top).toBeLessThan(box(title).bottom);
  },
};

export const DefaultDark: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};

/**
 * The soft button stands off its filled card in either scheme: its tint
 * nearly matches the card's surface, so a 1px accent edge, at least 1.5:1 on
 * the card (as the contrast test holds it), bounds it.
 */
export const SetOffTheCard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const [name, testId] of [
      ["Claim", "rewards-card"],
      ["Withdraw", "withdraw-card"],
    ] as const) {
      const button = canvas.getByRole("button", { name });
      const setOff = softControlSetOff(
        button,
        getComputedStyle(canvas.getByTestId(testId)).backgroundColor
      );

      await expect(setOff.fillDiffers).toBe(true);
      await expect(setOff.edgeWidth).toBe("1px");
      await expect(setOff.edgeOpaque).toBe(true);
      await expect(setOff.edgeContrast).toBeGreaterThanOrEqual(1.5);
    }
  },
};

export const SetOffTheCardDark: Story = {
  ...SetOffTheCard,
  globals: { colorScheme: "dark" },
};

/**
 * One balance offering several actions holds all their buttons, in order,
 * each running its own action.
 */
export const SeveralActions: Story = {
  args: {
    actions: [
      { label: "Restake", onClick: onRestake },
      { label: "Claim", onClick: onClaim },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByTestId("rewards-card");
    const restake = within(card).getByRole("button", { name: "Restake" });
    const claim = within(card).getByRole("button", { name: "Claim" });

    await expect(box(restake).right).toBeLessThan(box(claim).left);
    await expect(box(card).right - box(claim).right).toBe(contentInset(card));
    await userEvent.click(restake);
    await expect(onRestake).toHaveBeenCalledTimes(1);
    await expect(onClaim).not.toHaveBeenCalled();
  },
};

/**
 * An action offered several times on one balance is a row each, under the
 * title, its button at the row's end.
 */
export const Rows: Story = {
  args: {
    label: "Unstaked",
    title: <Text.Strong>3 SOL</Text.Strong>,
    description: undefined,
    actions: [],
    items: [
      {
        key: "a",
        title: "Withdraw 1 of 2",
        action: { label: "Withdraw", onClick: onWithdraw },
      },
      {
        key: "b",
        title: "Withdraw 2 of 2",
        action: { label: "Withdraw", onClick: onClaim },
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByTestId("rewards-card");
    const [first, second] = within(card).getAllByRole("button", {
      name: "Withdraw",
    });
    if (!first || !second) throw new Error("Expected a button per row.");

    await expect(box(first).bottom).toBeLessThanOrEqual(box(second).top);
    await expect(box(card).right - box(second).right).toBe(contentInset(card));
    await userEvent.click(first);
    await expect(onWithdraw).toHaveBeenCalledTimes(1);
  },
};

/**
 * The screen's call to action: the leading card tints in the accent and its
 * primary button fills, while a sibling card keeps its soft button. The
 * figure the card offers can read in the success tone, as claimable amounts
 * do.
 */
export const Primary: Story = {
  args: {
    tone: "accent",
    actions: [{ label: "Claim", onClick: onClaim, primary: true }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const claim = canvas.getByRole("button", { name: "Claim" });
    const withdraw = canvas.getByRole("button", { name: "Withdraw" });
    const fill = (element: Element) =>
      getComputedStyle(element).backgroundColor;

    await expect(fill(claim)).not.toBe(fill(withdraw));
    await expect(fill(canvas.getByTestId("rewards-card"))).not.toBe(
      fill(canvas.getByTestId("withdraw-card"))
    );
    await userEvent.click(claim);
    await expect(onClaim).toHaveBeenCalled();
  },
};

export const PrimaryDark: Story = {
  ...Primary,
  globals: { colorScheme: "dark" },
};

/**
 * An action the position needs because something is wrong leads in the
 * warning tone, saying why.
 */
export const Warning: Story = {
  args: {
    tone: "warning",
    label: "Staked",
    title: <Text.Strong>0.1 ATOM</Text.Strong>,
    description:
      "Chainflow is jailed, so this stake earns nothing until you move it.",
    actions: [
      {
        label: "Change validator",
        onClick: onChangeValidator,
        primary: true,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      getComputedStyle(canvas.getByTestId("rewards-card")).backgroundColor
    ).not.toBe(
      getComputedStyle(canvas.getByTestId("withdraw-card")).backgroundColor
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Change validator" })
    );
    await expect(onChangeValidator).toHaveBeenCalled();
  },
};

export const WarningDark: Story = {
  ...Warning,
  globals: { colorScheme: "dark" },
};

/**
 * A button can open the card's content, such as the amount its action
 * takes, and says whether it is open.
 */
export const Opened: Story = {
  args: {
    actions: [{ label: "Unlock", onClick: onClaim, expanded: true }],
    children: <Text tone="muted">Amount field</Text>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const unlock = canvas.getByRole("button", { name: "Unlock" });

    await expect(unlock).toHaveAttribute("aria-expanded", "true");
    await expect(box(canvas.getByText("Amount field")).top).toBeGreaterThan(
      box(unlock).bottom
    );
  },
};

/**
 * At a narrow width the text wraps and the button keeps its row, so sibling
 * cards keep one shape.
 */
export const Narrow: Story = {
  args: {
    title: (
      <>
        Rewards from your validator <Text.Strong>1,234.5678 POL</Text.Strong>
      </>
    ),
  },
  render: (args) => (
    <ContainerFrame width={280}>
      <ActionCard {...args} />
    </ContainerFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Claim" });
    const card = canvas.getByTestId("rewards-card");
    const title = canvas.getByText("Rewards from your validator", {
      exact: false,
    });

    await expect(box(title).right).toBeLessThanOrEqual(box(button).left);
    await expect(box(card).right - box(button).right).toBe(contentInset(card));
  },
};

/** Tab reaches each card's button in turn, and Enter runs its action. */
export const KeyboardActivation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Claim" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(onClaim).toHaveBeenCalledTimes(1);

    await userEvent.tab();
    await expect(
      canvas.getByRole("button", { name: "Withdraw" })
    ).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(onWithdraw).toHaveBeenCalledTimes(1);
    await expect(onClaim).toHaveBeenCalledTimes(1);
  },
};

/**
 * An action under way: its button is busy and ignores activation, and Tab
 * passes over it to the next card's button.
 */
export const Loading: Story = {
  args: { actions: [{ label: "Claim", onClick: onClaim, loading: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const claim = canvas.getByRole("button", { name: "Claim" });

    await expect(claim).toHaveAttribute("aria-busy", "true");
    await expect(claim).toBeDisabled();

    await userEvent.tab();
    await expect(claim).not.toHaveFocus();
    await expect(
      canvas.getByRole("button", { name: "Withdraw" })
    ).toHaveFocus();

    claim.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(claim, { pointerEventsCheck: 0 });
    await expect(onClaim).not.toHaveBeenCalled();
  },
};

/**
 * An action that cannot run: its button is disabled, not busy, and Tab
 * passes over it to the next card's button.
 */
export const Disabled: Story = {
  args: { actions: [{ label: "Claim", onClick: onClaim, disabled: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const claim = canvas.getByRole("button", { name: "Claim" });

    await expect(claim).toBeDisabled();
    await expect(claim).not.toHaveAttribute("aria-busy");

    await userEvent.tab();
    await expect(claim).not.toHaveFocus();
    await expect(
      canvas.getByRole("button", { name: "Withdraw" })
    ).toHaveFocus();

    claim.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(claim, { pointerEventsCheck: 0 });
    await expect(onClaim).not.toHaveBeenCalled();
  },
};
