import type { Html } from "effect/ui/html";

import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import { decodeTokenId, type TokenId } from "../../../../domain/borrow/ids.ts";
import type { BorrowNetwork } from "../../../../domain/borrow/network.ts";
import { toBorrowNetworkToken } from "../../../../domain/borrow/token.ts";
import type { WidgetConfig } from "../../../../services/config/widget-config-model.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import {
  formatPercent,
  formatRoundedPercent,
  formatTokenAmount,
  formatUsd,
} from "../../../../shared/lib/number-format.ts";
import { PickerTrigger, SelectSheet, type Tone } from "../../../../ui/index.ts";
import { tokenLogo } from "../../../widget-instance/index.ts";
import {
  type BorrowCollateralOption,
  filterBorrowCollateralOptions,
} from "../model/market-groups.ts";
import type { SheetState } from "./market-select.ts";

// Smaller supply rates format as "<0.01%" and read as noise next to LTV terms.
const MIN_SHOWN_SUPPLY_RATE = 0.0001;

// A collateral's supply rate is a positive rate, the one use of green.
const earnsTone: Tone = "success";

const optionId = (collateralToken: CollateralToken) =>
  collateralToken.token.address ?? collateralToken.token.symbol;

/**
 * Chooses the collateral to supply from the selected market's tokens. With
 * one token it only names it.
 */
export const collateralSelect = <M>(
  h: Html.H<M>,
  options: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    collateralOptions: ReadonlyArray<BorrowCollateralOption>;
    marketNetwork: BorrowNetwork;
    selectedCollateralTokenId: TokenId | null;
    sheet: SheetState;
    onOpen: M;
    onClose: M;
    onQuery: (query: string) => M;
    onSelect: (collateralToken: CollateralToken) => M;
  }>
) => {
  const { collateralOptions, configuration, marketNetwork, sheet } = options;
  const { t, language } = options.translator;
  const selected =
    collateralOptions.find(
      ({ collateralToken }) =>
        decodeTokenId(collateralToken.token) ===
        options.selectedCollateralTokenId
    )?.collateralToken ?? collateralOptions[0]?.collateralToken;
  if (selected === undefined) return null;

  const logoOf = (collateralToken: CollateralToken) =>
    tokenLogo(
      configuration,
      toBorrowNetworkToken({
        network: marketNetwork,
        token: collateralToken.token,
      })
    );
  const label = selected.token.symbol;

  if (collateralOptions.length <= 1) {
    return PickerTrigger(h, {
      readOnly: true,
      testId: "borrow-collateral-select",
      label,
      logo: logoOf(selected),
    });
  }

  return [
    PickerTrigger(h, {
      testId: "borrow-collateral-select",
      pickerKey: "borrow-collateral-select",
      label,
      logo: logoOf(selected),
      onPress: options.onOpen,
    }),
    SelectSheet(h, {
      key: "borrow-collateral-select",
      open: sheet.open,
      onClose: options.onClose,
      testIds: {
        container: "select-modal__container",
        title: "select-modal__title",
        search: "select-modal__search-input",
      },
      title: t("borrow.form.select_collateral"),
      closeLabel: t("shared.close"),
      listLabel: t("borrow.form.collateral_assets"),
      selectedId: optionId(selected),
      onSelect: (id) => {
        const option = collateralOptions.find(
          ({ collateralToken }) => optionId(collateralToken) === id
        );
        return option === undefined
          ? options.onClose
          : options.onSelect(option.collateralToken);
      },
      search: {
        value: sheet.query,
        onChange: options.onQuery,
        label: t("shared.search"),
        placeholder: t("borrow.form.search_assets"),
        clearLabel: t("shared.clear_search"),
      },
      empty: { title: t("borrow.form.no_assets") },
      options: filterBorrowCollateralOptions({
        options: collateralOptions,
        search: sheet.query,
      }).map(({ collateralToken, walletAmount, walletUsd }) => ({
        id: optionId(collateralToken),
        testId: `borrow-collateral-select__item_${optionId(collateralToken)}`,
        title: collateralToken.token.symbol,
        subtitle: t("borrow.form.collateral_terms", {
          liquidationThreshold: formatPercent(
            collateralToken.liquidationThreshold,
            language
          ),
          maxLtv: formatPercent(collateralToken.maxLtv, language),
        }),
        badges: collateralToken.supplyRate.gte(MIN_SHOWN_SUPPLY_RATE)
          ? [
              {
                label: t("borrow.form.collateral_earns", {
                  rate: formatRoundedPercent(
                    collateralToken.supplyRate,
                    language
                  ),
                }),
                tone: earnsTone,
              },
            ]
          : undefined,
        value: walletAmount?.gt(0)
          ? formatTokenAmount(walletAmount, language, "down")
          : undefined,
        subvalue: walletUsd?.gt(0) ? formatUsd(walletUsd, language) : undefined,
        logo: logoOf(collateralToken),
      })),
    }),
  ];
};
