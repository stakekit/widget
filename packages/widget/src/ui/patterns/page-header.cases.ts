import { Schema } from "effect";

import { controlledCases, sampleCases } from "../case-samples.ts";
import { PageHeader, Text } from "../index.ts";

export const PageHeaderCases = sampleCases("PageHeader", {
  titleOnly: (h) => PageHeader(h, { title: "Activity" }),
  loadingTitle: (h) => PageHeader(h, { parent: "Positions" }),
  longTitle: (h) =>
    PageHeader(h, {
      parent: "Positions",
      title: "Lido staked ETH on Ethereum mainnet with a long provider name",
    }),
});

/** A header whose back press the caller counts. */
export const PageHeaderBackCases = controlledCases(
  "PageHeader",
  Schema.Number,
  {
    breadcrumb: {
      initial: 0,
      view: (h, backs, set) =>
        h.div.children(
          PageHeader(h, {
            parent: "Positions",
            title: "Lido staked ETH",
            back: { label: "Back", onPress: set(backs + 1), testId: "back" },
          }),
          Text(h, { as: "p" }).children(`Back pressed: ${backs}`)
        ),
    },
  }
);
