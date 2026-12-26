import type { Html } from "effect/ui/html";

import { sampleCases } from "../case-samples.ts";
import { Card, SplitView, Stack, Text, WidgetFrame } from "../index.ts";

const footer = { poweredByLabel: "Powered by", brandName: "StakeKit" };

const form = <M>(h: Html.H<M>) =>
  Stack(h, { gap: 12 }).children(
    Text(h, { variant: "heading", as: "h2" }).children("Stake"),
    Card(h).children(Text(h, { as: "p" }).children("1.5 ETH"))
  );

const details = <M>(h: Html.H<M>) =>
  Stack(h, { gap: 12 }).children(
    Text(h, { variant: "heading", as: "h2" }).children("Lido staked ETH"),
    ...["Reward rate", "Unstaking period", "Provider", "Network"].map((fact) =>
      Card(h)
        .key(fact)
        .children(Text(h, { as: "p" }).children(fact))
    )
  );

/** A wide frame holding a split view, as the Dashboard lays out Earn. */
const inFrame = <M>(h: Html.H<M>, view: Parameters<typeof SplitView<M>>[1]) =>
  WidgetFrame(h, { ...footer, width: "wide", page: SplitView(h, view) });

export const SplitViewCases = sampleCases("SplitView", {
  bothPanes: (h) =>
    inFrame(h, {
      primary: form(h),
      secondary: details(h),
      secondaryLabel: "Details",
    }),
  primaryOnly: (h) =>
    inFrame(h, { primary: form(h), secondaryLabel: "Details" }),
  secondaryOnly: (h) =>
    inFrame(h, { secondary: details(h), secondaryLabel: "Details" }),
});
