import { sampleCases } from "../case-samples.ts";
import { Icon, InlineIcon, Text } from "../index.ts";

export const InlineIconCases = sampleCases("InlineIcon", {
  body: (h) =>
    Text(h, { as: "p" }).children(
      InlineIcon(h, { variant: "body", gap: 4 }).children(
        Icon(h, { name: "ClockIcon", size: "sm" })
      ),
      "Unbonding takes 21 days, and the wrapped lines start at the text's own left edge."
    ),
  heading: (h) =>
    Text(h, { variant: "heading", as: "h3" }).children(
      InlineIcon(h, { variant: "heading", gap: 8 }).children(
        Icon(h, { name: "ShieldIcon", size: "md" })
      ),
      "Risk"
    ),
});
