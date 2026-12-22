import { type SelectOption, Select, Stack } from "../index.ts";
import {
  PopupCaseMessage,
  type PopupCaseState,
  popupCases,
} from "../overlays/popup-cases.ts";

type Network = "ethereum" | "solana" | "cosmos";

const networks: ReadonlyArray<SelectOption<Network>> = [
  { value: "ethereum", label: "Ethereum" },
  { value: "solana", label: "Solana" },
  { value: "cosmos", label: "Cosmos", disabled: true },
];

const sorts: ReadonlyArray<SelectOption> = [
  { value: "apy", label: "Highest APY" },
  { value: "tvl", label: "Highest TVL" },
];

const closeLabel = "Close the list";

/** What a caller passes a Select: its state and the messages it keeps. */
const controlled = ({ open, value }: PopupCaseState) => ({
  closeLabel,
  open,
  value: networks.find((network) => network.value === value)?.value ?? null,
  onOpenChange: (next: boolean) => PopupCaseMessage.ChangedOpen({ open: next }),
  onValueChange: (next: string) => PopupCaseMessage.Picked({ value: next }),
});

export const SelectCases = popupCases("Select", {
  chosen: {
    value: "ethereum",
    view: (h, state) =>
      Select(h, {
        ...controlled(state),
        options: networks,
        label: "Network",
        testId: "network",
      }),
  },
  placeholder: {
    view: (h, state) =>
      Select(h, {
        ...controlled(state),
        options: networks,
        label: "Network",
        placeholder: "Choose a network",
      }),
  },
  open: {
    open: true,
    value: "solana",
    view: (h, state) =>
      Select(h, { ...controlled(state), options: networks, label: "Network" }),
  },
  sizes: {
    value: "ethereum",
    view: (h, state) =>
      Stack(h, { gap: 8 }).children(
        (["sm", "md", "lg"] as const).map((size) =>
          Select(h, {
            ...controlled(state),
            key: size,
            open: false,
            size,
            options: networks,
            label: `Network, ${size}`,
          })
        )
      ),
  },
  disabled: {
    value: "ethereum",
    view: (h, state) =>
      Select(h, {
        ...controlled(state),
        options: networks,
        label: "Network",
        disabled: true,
      }),
  },
  iconTrigger: {
    value: "tvl",
    view: (h, { open, value }) =>
      Select(h, {
        open,
        value,
        onOpenChange: (next) => PopupCaseMessage.ChangedOpen({ open: next }),
        onValueChange: (next) => PopupCaseMessage.Picked({ value: next }),
        options: sorts,
        label: "Sort yields",
        closeLabel,
        iconTrigger: { icon: "SortIcon", marked: value !== "apy" },
      }),
  },
});
