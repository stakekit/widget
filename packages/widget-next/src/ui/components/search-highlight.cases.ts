import { sampleCases } from "../case-samples.ts";
import { SearchHighlight, Text } from "../index.ts";

export const SearchHighlightCases = sampleCases("SearchHighlight", {
  matches: (h) =>
    Text(h).children(
      ...SearchHighlight(h, { text: "Lido Staked Ether", query: "st eth" })
    ),
  noQuery: (h) =>
    Text(h).children(
      ...SearchHighlight(h, { text: "Lido Staked Ether", query: undefined })
    ),
});
