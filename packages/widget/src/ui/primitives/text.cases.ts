import { sampleCases } from "../case-samples.ts";
import { Stack, Text, TextMark, TextStrong } from "../index.ts";

const tones = [
  "default",
  "muted",
  "subtle",
  "accent",
  "success",
  "warning",
  "danger",
] as const;

export const TextCases = sampleCases("Text", {
  roles: (h) =>
    Stack(h, { gap: 8 }).children(
      Text(h, { variant: "display", as: "p" }).children("1,234.56"),
      Text(h, { variant: "title", as: "h2" }).children("Title"),
      Text(h, { variant: "heading", as: "h3" }).children("Heading"),
      Text(h, { variant: "metric" }).children("4.20%"),
      Text(h).children("Body text"),
      Text(h, { variant: "label" }).children("Label"),
      Text(h, { variant: "caption" }).children("Caption"),
      Text(h, { variant: "overline" }).children("Overline")
    ),
  // `subtle` is for disabled and decorative text, which needs no contrast.
  tones: (h) =>
    Stack(h, { gap: 4 }).children(
      tones
        .filter((tone) => tone !== "subtle")
        .map((tone) => Text(h, { tone }).children(`The ${tone} tone`))
    ),
  weights: (h) =>
    Stack(h, { gap: 4 }).children(
      Text(h, { weight: "regular" }).children("Regular"),
      Text(h, { weight: "medium" }).children("Medium"),
      Text(h, { weight: "semibold" }).children("Semibold")
    ),
  numeric: (h) =>
    Stack(h, { gap: 4, align: "end" }).children(
      Text(h, { numeric: true }).children("1,111.11"),
      Text(h, { numeric: true }).children("88.80")
    ),
  withIcon: (h) =>
    Text(h, { as: "p", tone: "muted", icon: "InfoIcon" }).children(
      "An info line whose text wraps under the icon rather than beside it, at the text's own edge."
    ),
  truncated: (h) =>
    Text(h, { truncate: true }).children(
      "A single line cut with an ellipsis once it runs past the width it has"
    ),
  centered: (h) =>
    Text(h, { as: "p", align: "center" }).children("Centered under an icon"),
  breakAnywhere: (h) =>
    Text(h, { as: "p", breakAnywhere: true, numeric: true }).children(
      "0.000000000000000000000000000000000000000000000000000000123456789"
    ),
  emphasis: (h) =>
    Text(h, { as: "p" }).children(
      "Stake ",
      TextMark(h).children("100 ETH"),
      " and earn ",
      TextStrong(h).children("4.2%"),
      " a year."
    ),
});
