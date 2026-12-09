import { Schema } from "effect";

import { controlledCases } from "../case-samples.ts";
import { Field, SearchInput, Stack } from "../index.ts";

export const FieldCases = controlledCases("Field", Schema.String, {
  default: {
    initial: "",
    view: (h, value, set) =>
      Field(h, {
        label: "Search tokens",
        description: "By name or symbol",
        input: (field) =>
          SearchInput(h, {
            value,
            onChange: set,
            clearLabel: "Clear search",
            field,
          }),
      }),
  },
  withError: {
    initial: "zzz",
    view: (h, value, set) =>
      Field(h, {
        label: "Search tokens",
        description: "By name or symbol",
        error: "No token matches",
        input: (field) =>
          SearchInput(h, {
            value,
            onChange: set,
            clearLabel: "Clear search",
            field,
          }),
      }),
  },
  withWarning: {
    initial: "",
    view: (h, value, set) =>
      Field(h, {
        label: "Search tokens",
        description: "By name or symbol",
        descriptionAtEnd: true,
        warning: "Some networks are unavailable",
        input: (field) =>
          SearchInput(h, {
            value,
            onChange: set,
            clearLabel: "Clear search",
            field,
          }),
      }),
  },
  disabled: {
    initial: "usdc",
    view: (h, value, set) =>
      Field(h, {
        label: "Search tokens",
        disabled: true,
        input: (field) =>
          SearchInput(h, {
            value,
            onChange: set,
            clearLabel: "Clear search",
            field,
          }),
      }),
  },
});

export const SearchInputCases = {
  ...controlledCases("SearchInput", Schema.String, {
    empty: {
      initial: "",
      view: (h, value, set) =>
        SearchInput(h, {
          value,
          onChange: set,
          label: "Search tokens",
          clearLabel: "Clear search",
        }),
    },
    filled: {
      initial: "usdc",
      view: (h, value, set) =>
        SearchInput(h, {
          value,
          onChange: set,
          label: "Search tokens",
          clearLabel: "Clear search",
        }),
    },
    disabled: {
      initial: "usdc",
      view: (h, value, set) =>
        SearchInput(h, {
          value,
          onChange: set,
          label: "Search tokens",
          clearLabel: "Clear search",
          disabled: true,
        }),
    },
  }),
  ...controlledCases(
    "SearchInput",
    Schema.Struct({ query: Schema.String, active: Schema.Number }),
    {
      combobox: {
        initial: { query: "", active: -1 },
        view: (h, { query, active }, set) =>
          Stack(h, { gap: 8 }).children(
            SearchInput(h, {
              value: query,
              onChange: (next) => set({ query: next, active }),
              label: "Search tokens",
              clearLabel: "Clear search",
              listbox: {
                id: "results",
                expanded: true,
                activeOptionId: active === -1 ? undefined : `result-${active}`,
                onKey: (key) =>
                  set({
                    query,
                    active:
                      key === "ArrowDown"
                        ? Math.min(active + 1, 2)
                        : Math.max(active - 1, 0),
                  }),
              },
            }),
            h.div
              .attrs({
                id: "results",
                role: "listbox",
                "aria-label": "Results",
              })
              .children(
                ...["ETH", "USDC", "DAI"].map((option, index) =>
                  h.div
                    .attrs({
                      id: `result-${index}`,
                      role: "option",
                      tabindex: "-1",
                      "aria-selected": `${index === active}`,
                    })
                    .children(option)
                )
              )
          ),
      },
    }
  ),
};
