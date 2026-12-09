import type { Component } from "effect/ui";
import { Case } from "effect/ui/testing";

import { CopyButton } from "../index.ts";

const props: Component.Props<typeof CopyButton> = {
  value: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
  label: "Copy address",
  copiedLabel: "Copied",
};
const small: Component.Props<typeof CopyButton> = { ...props, size: "sm" };

export const CopyButtonCases = Case.make(CopyButton, {
  extraSmall: { props },
  small: { props: small },
  copied: { props, model: { copies: 1, shown: 1 } },
});
