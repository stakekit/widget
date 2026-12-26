import type { Html } from "effect/ui/html";

import type { MarketId } from "../../../../domain/borrow/ids.ts";
import type { Integration } from "../../../../domain/borrow/integration.ts";
import {
  getBorrowMarketPairLabel,
  getListedCollateralTokens,
  getMarketAvailableLiquidityUsd,
  type Market,
} from "../../../../domain/borrow/market.ts";
import { getBorrowOriginationFeeBps } from "../../../../domain/borrow/origination-fee.ts";
import { toBorrowNetworkToken } from "../../../../domain/borrow/token.ts";
import type { WidgetConfig } from "../../../../services/config/widget-config-model.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import {
  formatRoundedPercent,
  formatUsd,
} from "../../../../shared/lib/number-format.ts";
import { PickerTrigger, SelectSheet } from "../../../../ui/index.ts";
import { formatBorrowProviderName } from "../../../borrow-presentation/index.ts";
import {
  type ResolvedTokenLogo,
  tokenLogo,
} from "../../../widget-instance/index.ts";
import { filterBorrowMarketGroups } from "../model/market-groups.ts";

/** A sheet the page holds: whether it shows, and what is searched in it. */
export type SheetState = Readonly<{ open: boolean; query: string }>;

/**
 * A row's logo tells its market apart from the group's lent token in the
 * header: an isolated market shows its collateral, a pool its provider.
 */
const marketLogo = ({
  configuration,
  loanLogo,
  market,
  providerLogoUri,
  providerName,
}: {
  readonly configuration: WidgetConfig;
  readonly loanLogo: ResolvedTokenLogo;
  readonly market: Market;
  readonly providerLogoUri: string | undefined;
  readonly providerName: string;
}): ResolvedTokenLogo => {
  const collateralToken =
    market.type === "isolated" ? market.collateralTokens[0] : undefined;

  if (collateralToken) {
    return {
      ...tokenLogo(
        configuration,
        toBorrowNetworkToken({
          network: market.network,
          token: collateralToken.token,
        })
      ),
      name: collateralToken.token.symbol,
    };
  }

  // The provider stands for the pool, on the lent token's network badge.
  return {
    name: providerName,
    ...(providerLogoUri ? { src: providerLogoUri } : {}),
    ...(loanLogo.networkSrc ? { networkSrc: loanLogo.networkSrc } : {}),
  };
};

/**
 * Chooses the market to borrow from: markets grouped by the token they lend,
 * each group headed by its best rate. With one market it only names it.
 */
export const marketSelect = <M>(
  h: Html.H<M>,
  options: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    integrations: ReadonlyArray<Integration>;
    markets: ReadonlyArray<Market>;
    selectedMarketId: MarketId | null;
    sheet: SheetState;
    onOpen: M;
    onClose: M;
    onQuery: (query: string) => M;
    onSelect: (marketId: MarketId) => M;
  }>
) => {
  const { configuration, integrations, markets, sheet } = options;
  const { t, language } = options.translator;
  const selectedMarket =
    markets.find((market) => market.id === options.selectedMarketId) ??
    markets[0];
  if (selectedMarket === undefined) return null;

  const logo = tokenLogo(
    configuration,
    toBorrowNetworkToken({
      network: selectedMarket.network,
      token: selectedMarket.loanToken,
    })
  );
  const label = selectedMarket.loanToken.symbol;

  if (markets.length <= 1) {
    return PickerTrigger(h, {
      readOnly: true,
      testId: "borrow-market-select",
      label,
      logo,
    });
  }

  const integrationsById = new Map(
    integrations.map((integration) => [integration.id, integration])
  );
  const groups = filterBorrowMarketGroups({
    integrations,
    markets,
    search: sheet.query,
  });

  return [
    PickerTrigger(h, {
      testId: "borrow-market-select",
      pickerKey: "borrow-market-select",
      label,
      logo,
      onPress: options.onOpen,
    }),
    SelectSheet(h, {
      key: "borrow-market-select",
      open: sheet.open,
      onClose: options.onClose,
      testIds: {
        container: "select-modal__container",
        title: "select-modal__title",
        search: "select-modal__search-input",
      },
      title: t("borrow.form.select_market"),
      closeLabel: t("shared.close"),
      listLabel: t("borrow.form.borrowable_assets"),
      selectedId: selectedMarket.id,
      onSelect: (id) => {
        const market = markets.find((candidate) => candidate.id === id);
        return market === undefined
          ? options.onClose
          : options.onSelect(market.id);
      },
      search: {
        value: sheet.query,
        onChange: options.onQuery,
        label: t("shared.search"),
        placeholder: t("borrow.form.search_assets"),
        clearLabel: t("shared.clear_search"),
      },
      empty: { title: t("borrow.form.no_assets") },
      groups: groups.map((group) => {
        const bestRate = formatRoundedPercent(group.bestRate, language);
        const loanLogo = tokenLogo(
          configuration,
          toBorrowNetworkToken({
            network: group.network,
            token: group.loanToken,
          })
        );

        return {
          key: group.key,
          label: group.loanToken.symbol,
          testId: "borrow-market-select__group",
          logo: { ...loanLogo, name: group.loanToken.symbol },
          caption:
            group.marketItems.length > 1
              ? t("borrow.form.rate_from", { rate: bestRate })
              : bestRate,
          options: group.marketItems.map((market) => {
            const integration = integrationsById.get(market.integrationId);
            const providerName = formatBorrowProviderName(
              integration?.name ?? market.integrationId
            );
            const isPool = market.type === "pool";
            const feeBps = getBorrowOriginationFeeBps(market);

            return {
              id: market.id,
              testId: `borrow-market-select__item_${market.id}`,
              title: isPool ? providerName : getBorrowMarketPairLabel(market),
              subtitle: isPool
                ? t("borrow.form.pooled_collaterals", {
                    count: getListedCollateralTokens(market).length,
                  })
                : providerName,
              value: formatRoundedPercent(market.borrowRate, language),
              subvalue: [
                t("borrow.form.liquidity_available", {
                  amount: formatUsd(
                    getMarketAvailableLiquidityUsd(market),
                    language
                  ),
                }),
                ...(feeBps > 0
                  ? [
                      t("borrow.form.origination_fee_value", {
                        value: formatRoundedPercent(feeBps / 10_000, language),
                      }),
                    ]
                  : []),
              ].join(" · "),
              logo: marketLogo({
                configuration,
                loanLogo,
                market,
                providerLogoUri: integration?.metadata.logoURI,
                providerName,
              }),
            };
          }),
        };
      }),
    }),
  ];
};
