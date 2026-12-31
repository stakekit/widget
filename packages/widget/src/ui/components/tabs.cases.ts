import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import {
  type Changed,
  controlledCases,
  InSurfaceStyle,
  InTabsIndicator,
} from "../case-samples.ts";
import { Badge, Tabs, Text } from "../index.ts";

const pages = ["earn", "positions", "activity", "settings"] as const;
type Page = (typeof pages)[number];

const tabs = [
  { value: "earn", label: "Earn" },
  {
    value: "positions",
    label: "Positions",
    count: 4,
    countLabel: "4 actions to take",
  },
  { value: "activity", label: "Activity" },
  { value: "settings", label: "Settings", separated: true, disabled: true },
] as const;

const tabList = (
  h: Html.H<Changed<Page>>,
  value: Page,
  set: (value: Page) => Changed<Page>,
  trailing?: "badge" | "none",
  transitionContent = false
) =>
  Tabs(h, {
    tabs,
    value,
    onChange: set,
    label: "Sections",
    transitionContent,
    content: Text(h).children(`The ${value} page`),
    trailing:
      trailing === undefined
        ? undefined
        : trailing === "badge" && Badge(h, { label: "Ethereum" }),
  });

export const TabsCases = controlledCases("Tabs", Schema.Literals(pages), {
  underline: {
    initial: "earn",
    view: (h, value, set) => tabList(h, value, set),
  },
  transitioningPanel: {
    initial: "earn",
    view: (h, value, set) => tabList(h, value, set, undefined, true),
  },
  underlineFullRowRule: {
    initial: "positions",
    view: (h, value, set) =>
      InSurfaceStyle(h, "outlined").children(tabList(h, value, set, "badge")),
  },
  withControls: {
    initial: "earn",
    view: (h, value, set) => tabList(h, value, set, "badge"),
  },
  pill: {
    initial: "activity",
    view: (h, value, set) =>
      InTabsIndicator(h, "pill").children(tabList(h, value, set)),
  },
  // Controls yet to show: the pill track hugs its tabs as beside them.
  pillAwaitingControls: {
    initial: "activity",
    view: (h, value, set) =>
      InTabsIndicator(h, "pill").children(tabList(h, value, set, "none")),
  },
  tint: {
    initial: "earn",
    view: (h, value, set) =>
      InTabsIndicator(h, "tint").children(tabList(h, value, set, "badge")),
  },
  scrollsAcross: {
    initial: "activity",
    view: (h, value, set) =>
      h.div.attr("style", "max-width: 160px").children(tabList(h, value, set)),
  },
});
