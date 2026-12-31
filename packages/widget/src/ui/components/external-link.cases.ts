import { Schema } from "effect";

import { controlledCases, sampleCases } from "../case-samples.ts";
import { Button, ExternalLink, Stack, Text } from "../index.ts";

const href =
  "https://etherscan.io/address/0x0000000000000000000000000000000000000000";

export const ExternalLinkCases = {
  ...sampleCases("ExternalLink", {
    inline: (h) =>
      ExternalLink(h, {
        href,
        label: "View on Etherscan",
        newTabLabel: "opens in a new tab",
      }),
    buttonLook: (h) =>
      Stack(h, { direction: "row", gap: 8 }).children(
        Button(h, { label: "Copy address" }),
        ExternalLink(h, {
          href,
          label: "Explorer",
          newTabLabel: "opens in a new tab",
          button: {},
        })
      ),
    wrapsInText: (h) =>
      Text(h, { as: "p" })
        .attr("style", "max-width:200px")
        .children(
          "Read more about the protocol in ",
          ExternalLink(h, {
            href,
            label: "the documentation of the provider",
            newTabLabel: "opens in a new tab",
          }),
          "."
        ),
  }),
  ...controlledCases("ExternalLink", Schema.Boolean, {
    recordsVisit: {
      initial: false,
      view: (h, visited, set) =>
        Stack(h, { gap: 8 }).children(
          ExternalLink(h, {
            href,
            label: "View on Etherscan",
            newTabLabel: "opens in a new tab",
            onPress: set(true),
          }),
          Text(h).children(visited ? "Visited" : "Not visited")
        ),
    },
  }),
};
