import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { TronResource } from "../../../domain/earn/tron-resource.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getYieldActionArg } from "../../../domain/earn/yield.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { Select, Stack, Text } from "../../../ui/index.ts";

const isTronResource = Schema.is(TronResource);

/**
 * The Tron resource a Yield Entry stakes for, when the yield asks for one;
 * null otherwise. Unset after a submit, it says so under the choice.
 */
export const TronResourceSelection = <M>(
  h: Html.H<M>,
  {
    invalid,
    onOpenChange,
    onSelect,
    open,
    selectedYield,
    translator: { t },
    value,
  }: Readonly<{
    selectedYield: EarnYieldWithProvider | null;
    value: TronResource | null;
    invalid: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => M;
    onSelect: (value: TronResource) => M;
    translator: Translator;
  }>
) => {
  const tronResources = selectedYield
    ? getYieldActionArg(selectedYield, "enter", "tronResource")
    : null;
  if (!tronResources) return null;
  const placeholder = t("details.tron_resources.placeholder");
  return Stack(h, { gap: 4 }).children(
    Select(h, {
      key: "tron-resource",
      options: (tronResources.options ?? [])
        .filter(isTronResource)
        .map((option) => ({ label: option, value: option })),
      value,
      open,
      onOpenChange,
      onValueChange: onSelect,
      label: t("details.tron_resources.label"),
      closeLabel: t("shared.close"),
      placeholder,
    }),
    invalid &&
      Text(h, { variant: "caption", tone: "danger" }).children(placeholder)
  );
};
