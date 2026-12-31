import type BigNumber from "bignumber.js";

import type { Token } from "../../../domain/token/token.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatTokenAmount } from "../../../shared/lib/number-format.ts";
import { PickerTrigger, SelectSheet, Stack } from "../../../ui/index.ts";
import { tokenLogo } from "../../widget-instance/index.ts";
import type { H, PositionActionsMessage } from "./position-action-message.ts";
import type { AmountView } from "./position-amount.ts";

/** The token an amount is in, chosen from a sheet when there are several. */
export const positionTokenPicker = (
  h: H,
  {
    key,
    configuration,
    translator: { t, language: locale },
    options,
    selected,
    open,
    onOpen,
    onClose,
    onSelect,
    testId,
  }: Readonly<{
    key: string;
    configuration: AmountView["configuration"];
    translator: Translator;
    options: ReadonlyArray<
      Readonly<{ id: string; token: Token; amount: BigNumber | null }>
    >;
    selected: Readonly<{ id: string; token: Token }>;
    open: boolean;
    onOpen: PositionActionsMessage;
    onClose: PositionActionsMessage;
    onSelect: (id: string) => PositionActionsMessage;
    /** Each option's is this one with its token's symbol. */
    testId: string;
  }>
) => {
  const { name: _, ...logo } = tokenLogo(configuration, selected.token);
  const trigger = { label: selected.token.symbol, logo, testId };
  if (options.length <= 1) {
    return PickerTrigger(h, { ...trigger, readOnly: true });
  }
  return Stack(h).children(
    PickerTrigger(h, { ...trigger, pickerKey: key, onPress: onOpen }),
    SelectSheet(h, {
      key,
      title: t("select_token.title"),
      closeLabel: t("shared.close"),
      listLabel: t("select_token.title"),
      open,
      onClose,
      options: options.map(({ id, token, amount }) => ({
        id,
        title: token.symbol,
        subtitle: token.name,
        logo: tokenLogo(configuration, token),
        testId: `${testId}-${token.symbol}`,
        value: amount?.isGreaterThan(0)
          ? formatTokenAmount(amount, locale, "down")
          : undefined,
      })),
      selectedId: selected.id,
      onSelect,
      testIds: {
        container: "select-modal__container",
        title: "select-modal__title",
      },
    })
  );
};
