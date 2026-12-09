import { Record } from "effect";

import { sampleCases } from "../case-samples.ts";
import { glyphs } from "../icons/glyphs.ts";
import { type FixedIconName, Icon, Stack, Text } from "../index.ts";

const fixedNames = Record.keys(glyphs).filter(
  (name): name is FixedIconName => name !== "ArrowIcon"
);

export const IconCases = sampleCases("Icon", {
  set: (h) =>
    Stack(h, { direction: "row", gap: 8, wrap: true }).children(
      fixedNames.map((name) => Icon(h, { name, label: name }))
    ),
  sizes: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      Icon(h, { name: "CheckIcon", size: "sm" }),
      Icon(h, { name: "CheckIcon", size: "md" }),
      Icon(h, { name: "CheckIcon", size: "lg" }),
      Icon(h, { name: "CheckIcon", size: "xl" })
    ),
  tones: (h) =>
    Stack(h, { direction: "row", gap: 8 }).children(
      Icon(h, { name: "InfoIcon", tone: "accent", label: "Accent" }),
      Icon(h, { name: "CheckCircleIcon", tone: "success", label: "Success" }),
      Icon(h, { name: "WarningIcon", tone: "warning", label: "Warning" }),
      Icon(h, { name: "XIcon", tone: "danger", label: "Danger" }),
      Icon(h, { name: "HelpIcon", tone: "muted", label: "Muted" })
    ),
  arrows: (h) =>
    Stack(h, { direction: "row", gap: 8 }).children(
      (["down", "up", "left", "right"] as const).map((direction) =>
        Icon(h, { name: "ArrowIcon", direction, label: `Arrow ${direction}` })
      )
    ),
  decorative: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      Icon(h, { name: "WalletIcon" }),
      Text(h).children("Beside text that names it")
    ),
});
