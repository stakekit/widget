import { Schema } from "effect";

import { networkLogo, tokenLogo } from "../case-images.ts";
import {
  type Changed,
  type ControlledSample,
  controlledCases,
  InSurfaceStyle,
} from "../case-samples.ts";
import type { AmountSeparators } from "../components/amount-input-text.ts";
import { AmountPanel, PickerTrigger, Text } from "../index.ts";
import type { AmountPanelOptions } from "./amount-panel.ts";

const english: AmountSeparators = { decimal: ".", group: "," };

const Panel = Schema.Struct({
  amount: Schema.String,
  expanded: Schema.Boolean,
  revealed: Schema.Boolean,
  presses: Schema.Array(Schema.String),
});
type Panel = typeof Panel.Type;

const start = (amount = ""): Panel => ({
  amount,
  expanded: false,
  revealed: false,
  presses: [],
});

const logo = { src: tokenLogo, networkSrc: networkLogo };

type Message = Changed<Panel>;

/**
 * An amount panel, controlled by its Case, over the options it varies;
 * `press(name, patch)` records a press and applies `patch` to the state.
 */
const panel = (
  amount: string,
  options: (
    state: Panel,
    press: (name: string, patch?: Partial<Panel>) => Message
  ) => Partial<AmountPanelOptions<Message>> = () => ({}),
  surface?: "elevated"
): ControlledSample<Panel> => ({
  initial: start(amount),
  view: (h, state, set) => {
    const drawn = AmountPanel(h, {
      label: "Stake",
      value: state.amount,
      onChange: (next) => set({ ...state, amount: next }),
      separators: english,
      pasteError: "Not pasted. Use a number like 1234.56.",
      token: PickerTrigger(h, { label: "ETH", logo, testId: "token" }),
      fiatValue: state.amount === "" ? "$0.00" : `$${state.amount}`,
      testIds: {
        root: "panel",
        input: "amount",
        minimum: "minimum",
        max: "max",
      },
      ...options(state, (name, patch = {}) =>
        set({ ...state, ...patch, presses: [...state.presses, name] })
      ),
    });
    return h.div.children(
      surface === undefined
        ? drawn
        : InSurfaceStyle(h, surface).children(drawn),
      Text(h, { as: "p" }).children(`Pressed: ${state.presses.join(", ")}`)
    );
  },
});

export const AmountPanelCases = controlledCases("AmountPanel", Panel, {
  default: panel("1.5", () => ({
    balance: { short: "12.5 ETH available" },
  })),
  elevated: panel("", () => ({}), "elevated"),
  maxChip: panel("", (_, press) => ({
    balance: { short: "12.5 ETH available" },
    max: { label: "Max", onPress: press("max", { amount: "12.5" }) },
  })),
  fillMinimum: panel("", (_, press) => ({
    minimum: {
      text: "Min 0.01 ETH",
      fill: { label: "Fills in the minimum", onPress: press("minimum") },
    },
    limits: "Max 10 ETH",
  })),
  notes: panel("1", () => ({
    notes: [
      { id: "fee", text: "Network fee ≈ 0.0003 ETH ($0.52)" },
      { id: "kept", text: null },
    ],
  })),
  labelAbove: panel("", () => ({ labelPlacement: "above" })),
  labelPending: panel("", () => ({
    labelPlacement: "above",
    labelPending: true,
  })),
  invalid: panel("20", () => ({
    error: "Insufficient balance",
    limits: "Max 12.5 ETH",
    balance: { short: "12.5 ETH available" },
  })),
  balanceWarning: panel("", () => ({
    warning: "You need at least 1 ETH to stake",
    balance: { short: "0.2 ETH available" },
  })),
  invalidWithoutMessage: panel("", () => ({ invalid: true })),
  disabled: panel("1", (_, press) => ({
    disabled: true,
    max: { label: "Max", onPress: press("max") },
  })),
  fiatLoading: panel("1", () => ({ fiatValueLoading: true })),
  expandBalance: panel("", (state, press) => ({
    balance: {
      short: "12.5 ETH available",
      full: {
        text: "12.534217 ETH available",
        expanded: state.expanded,
        onToggle: press("toggle", { expanded: !state.expanded }),
      },
    },
  })),
  fillBalance: panel("", (_, press) => ({
    balance: {
      short: "12.5 ETH available",
      fill: { label: "Max", onPress: press("balance") },
    },
  })),
  confidentialBalance: panel("", (state, press) => ({
    balance: {
      short: state.revealed ? "12.5 cUSDC available" : "•••• cUSDC available",
      action: {
        label: state.revealed ? "Hide" : "Reveal",
        onPress: press("reveal", { revealed: !state.revealed }),
      },
    },
  })),
});
