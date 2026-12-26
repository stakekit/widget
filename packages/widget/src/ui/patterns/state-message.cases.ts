import { Schema } from "effect";

import { controlledCases, sampleCases } from "../case-samples.ts";
import {
  EmptyState,
  ErrorState,
  ExternalLink,
  Text,
  TextBreak,
} from "../index.ts";

/** An empty list whose action the caller counts. */
export const EmptyStateActionCases = controlledCases(
  "EmptyState",
  Schema.Number,
  {
    default: {
      initial: 0,
      view: (h, presses, set) =>
        EmptyState(h, {
          title: "No positions yet",
          body: "Positions you open show here, with their rewards.",
          action: { label: "Start earning", onPress: set(presses + 1) },
          secondaryAction: { label: "Learn more", onPress: set(presses + 10) },
        }).children(Text(h, { as: "p" }).children(`Pressed: ${presses}`)),
    },
  }
);

export const EmptyStateCases = sampleCases("EmptyState", {
  noResults: (h) =>
    EmptyState(h, {
      icon: "SearchIcon",
      title: "No results",
      body: "No yield matches “stETH”. Try another token or provider.",
    }),
  titleOnly: (h) => EmptyState(h, { title: "Nothing to claim" }),
  large: (h) =>
    EmptyState(h, {
      icon: "WrenchIcon",
      size: "lg",
      as: "h2",
      title: "Under maintenance",
      body: "We are working on it. Please check back soon.",
    }),
  structuredBody: (h) =>
    EmptyState(h, {
      title: "Not available in your region",
      body: [
        "Some networks can't be used from here.",
        TextBreak(h),
        ExternalLink(h, {
          href: "https://example.com/regions",
          label: "Supported regions",
          newTabLabel: "opens in a new tab",
        }),
      ],
    }),
});

/** An error whose retry the caller counts and can show as running. */
export const ErrorStateCases = controlledCases("ErrorState", Schema.Number, {
  default: {
    initial: 0,
    view: (h, retries, set) =>
      ErrorState(h, {
        title: "Couldn't load positions",
        body: "Check your connection and try again.",
        action: { label: "Try again", onPress: set(retries + 1) },
      }).children(Text(h, { as: "p" }).children(`Retries: ${retries}`)),
  },
  retrying: {
    initial: 0,
    view: (h, retries, set) =>
      ErrorState(h, {
        title: "Couldn't load positions",
        body: "Check your connection and try again.",
        action: {
          label: "Try again",
          onPress: set(retries + 1),
          loading: true,
        },
      }),
  },
  withoutAction: {
    initial: 0,
    view: (h) =>
      ErrorState(h, {
        title: "Couldn't load positions",
        body: "This yield is not available right now.",
      }),
  },
});
