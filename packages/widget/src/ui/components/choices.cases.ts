import { Schema } from "effect";

import { controlledCases } from "../case-samples.ts";
import { Checkbox, ExternalLink, Stack, Switch } from "../index.ts";

export const CheckboxCases = controlledCases("Checkbox", Schema.Boolean, {
  unchecked: {
    initial: false,
    view: (h, checked, set) =>
      Checkbox(h, { checked, onChange: set, label: "I accept the terms" }),
  },
  checked: {
    initial: true,
    view: (h, checked, set) =>
      Checkbox(h, { checked, onChange: set, label: "I accept the terms" }),
  },
  withLink: {
    initial: false,
    view: (h, checked, set) =>
      Checkbox(h, {
        checked,
        onChange: set,
        label: [
          "I accept the ",
          ExternalLink(h, {
            href: "https://yield.xyz/terms",
            label: "terms of use",
            newTabLabel: "opens in a new tab",
          }),
        ],
      }),
  },
  disabled: {
    initial: false,
    view: (h, checked, set) =>
      Stack(h, { gap: 8 }).children(
        Checkbox(h, {
          key: "off",
          checked,
          onChange: set,
          disabled: true,
          label: "Unavailable",
        }),
        Checkbox(h, {
          key: "on",
          checked: true,
          onChange: set,
          disabled: true,
          label: "Unavailable, checked",
        })
      ),
  },
});

export const SwitchCases = controlledCases("Switch", Schema.Boolean, {
  off: {
    initial: false,
    view: (h, checked, set) =>
      Switch(h, { checked, onChange: set, label: "Use as collateral" }),
  },
  on: {
    initial: true,
    view: (h, checked, set) =>
      Switch(h, { checked, onChange: set, label: "Use as collateral" }),
  },
  labelFirst: {
    initial: false,
    view: (h, checked, set) =>
      Switch(h, {
        checked,
        onChange: set,
        label: "Use as collateral",
        labelFirst: true,
      }),
  },
  disabled: {
    initial: false,
    view: (h, checked, set) =>
      Stack(h, { gap: 8 }).children(
        Switch(h, { checked, onChange: set, disabled: true, label: "Off" }),
        Switch(h, {
          checked: true,
          onChange: set,
          disabled: true,
          label: "On",
        })
      ),
  },
  labelHidden: {
    initial: false,
    view: (h, checked, set) =>
      Stack(h, { direction: "row", gap: 8, align: "center" }).children(
        h.span.children("USDC"),
        Switch(h, {
          checked,
          onChange: set,
          label: "Use USDC as collateral",
          labelHidden: true,
        })
      ),
  },
});
