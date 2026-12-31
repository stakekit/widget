import { Schema } from "effect";

import { controlledCases, InSurfaceStyle } from "../case-samples.ts";
import { ActionCard, Stack, Text, TextStrong } from "../index.ts";

const Pressed = Schema.Struct({
  last: Schema.String,
  open: Schema.Boolean,
});

const initial = { last: "none", open: false };

/** Action cards whose presses the caller records, as a position page would. */
export const ActionCardCases = controlledCases("ActionCard", Pressed, {
  default: {
    initial,
    view: (h, state, set) =>
      Stack(h, { gap: 8 }).children(
        ActionCard(h, {
          label: "Rewards",
          title: [TextStrong(h).children("1.335"), " POL"],
          actions: [
            { label: "Claim", onPress: set({ ...state, last: "Claim" }) },
            {
              label: "Restake",
              onPress: set({ ...state, last: "Restake" }),
              testId: "restake",
            },
          ],
        }),
        Text(h, { as: "p" }).children(`Pressed: ${state.last}`)
      ),
  },
  withdrawalOptions: {
    initial,
    view: (h, state, set) =>
      ActionCard(h, {
        tone: "accent",
        label: "Deposited",
        title: [
          TextStrong(h).children("0.01 USDC"),
          " ",
          Text(h, { variant: "caption", tone: "muted" }).children("$0.01"),
        ],
        actions: [
          {
            label: "Request withdrawal",
            primary: true,
            onPress: set({ ...state, last: "Request withdrawal" }),
          },
          {
            label: "Instant withdraw",
            onPress: set({ ...state, last: "Instant withdraw" }),
          },
        ],
      }),
  },
  setOffTheCard: {
    initial,
    view: (h, state, set) =>
      InSurfaceStyle(h, "elevated").children(
        ActionCard(h, {
          label: "Rewards",
          title: "1.335 POL",
          actions: [
            { label: "Claim", onPress: set({ ...state, last: "Claim" }) },
          ],
        })
      ),
  },
  rows: {
    initial,
    view: (h, state, set) =>
      ActionCard(h, {
        label: "Ready to withdraw",
        title: "3 stake accounts",
        items: ["A", "B", "C"].map((account) => ({
          key: account,
          title: `Account ${account} · 1.2 SOL`,
          action: {
            label: `Withdraw ${account}`,
            onPress: set({ ...state, last: `Withdraw ${account}` }),
          },
        })),
      }),
  },
  primary: {
    initial,
    view: (h, state, set) =>
      ActionCard(h, {
        tone: "accent",
        label: "Withdrawal ready",
        title: "12.5 ETH",
        description: "Unstaked tokens are ready to withdraw.",
        actions: [
          {
            label: "Withdraw",
            primary: true,
            onPress: set({ ...state, last: "Withdraw" }),
          },
        ],
      }),
  },
  warning: {
    initial,
    view: (h, state, set) =>
      ActionCard(h, {
        tone: "warning",
        label: "Validator jailed",
        title: "Your stake earns nothing",
        description: "Move it to another validator to keep earning.",
        actions: [{ label: "Move", onPress: set({ ...state, last: "Move" }) }],
      }),
  },
  opened: {
    initial,
    view: (h, state, set) =>
      ActionCard(h, {
        label: "Rewards",
        title: "1.335 POL",
        actions: [
          {
            label: "Restake",
            expanded: state.open,
            onPress: set({ ...state, open: !state.open }),
          },
        ],
        content: state.open && Text(h, { as: "p" }).children("Restake amount"),
      }),
  },
  loading: {
    initial,
    view: (h, state, set) =>
      ActionCard(h, {
        label: "Rewards",
        title: "1.335 POL",
        actions: [
          { label: "Claim", onPress: set(state), loading: true },
          { label: "Restake", onPress: set(state), disabled: true },
        ],
      }),
  },
});
