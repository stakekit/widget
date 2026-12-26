import { sampleCases } from "../case-samples.ts";
import { Badge, Card, Stack, Text } from "../index.ts";
import type { Tone } from "../index.ts";

const tones: ReadonlyArray<Tone> = [
  "neutral",
  "accent",
  "success",
  "warning",
  "danger",
  "info",
];

export const BadgeCases = sampleCases("Badge", {
  tonesAndVariants: (h) =>
    Stack(h, { gap: 8 }).children(
      ...(["soft", "outline"] as const).map((variant) =>
        Stack(h, { direction: "row", gap: 8, wrap: true }).children(
          ...tones.map((tone) => Badge(h, { tone, variant, label: tone }))
        )
      )
    ),
  withIcon: (h) =>
    Badge(h, { tone: "success", icon: "CheckCircleIcon", label: "Active" }),
  collapseBelowSm: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      Text(h).children("Validator"),
      Badge(h, {
        tone: "accent",
        icon: "PreferredIcon",
        collapse: "belowSm",
        label: "Preferred",
        testId: "badge",
      })
    ),
  onSurface: (h) =>
    Card(h).children(
      Stack(h, { direction: "row", gap: 8, wrap: true }).children(
        ...tones.map((tone) =>
          Badge(h, { tone, icon: "InfoIcon", label: `On ${tone}` })
        )
      )
    ),
  status: (h) =>
    Badge(h, { tone: "warning", role: "status", label: "Pending" }),
});
