import type BigNumber from "bignumber.js";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import type { Integration } from "../../../../domain/borrow/integration.ts";
import type { Market } from "../../../../domain/borrow/market.ts";
import { toBorrowNetworkToken } from "../../../../domain/borrow/token.ts";
import { exactZero } from "../../../../domain/finance/exact.ts";
import type { WidgetConfig } from "../../../../services/config/widget-config-model.ts";
import type { Translator } from "../../../../services/translation/widget-translation.ts";
import { formatNetworkName } from "../../../../shared/lib/formatters.ts";
import { formatAddress } from "../../../../shared/lib/general.ts";
import {
  AssetHeader,
  DetailList,
  DetailRow,
  Disclosure,
  EmptyState,
  ErrorState,
  MetricGroup,
  Stack,
  Text,
} from "../../../../ui/index.ts";
import { formatBorrowProviderName } from "../../../borrow-presentation/index.ts";
import { networkLogo, tokenLogo } from "../../../widget-instance/index.ts";
import type {
  BorrowEntryView,
  BorrowFormProjection,
} from "../model/borrow-entry.ts";
import { getBorrowDetailsModel } from "../model/details.ts";
import { borrowDetailsSkeleton } from "./skeletons.ts";

/** The sections of a market's details, each open until the user closes it. */
type DetailsSection = "about" | "stats" | "protocol";

type DetailsSections<M> = Readonly<{
  closed: ReadonlyArray<DetailsSection>;
  onToggle: (section: DetailsSection, open: boolean) => M;
}>;

/** Describes one market: rates, stats and protocol facts. */
export const borrowMarketDetails = <M>(
  h: Html.H<M>,
  options: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    collateralToken: CollateralToken | null;
    integration: Integration | null;
    market: Market;
    projection?: BorrowFormProjection | undefined;
    /** The max LTV a captured flow projected, which the card shows. */
    projectedMaxLtv?: BigNumber | undefined;
    sections: DetailsSections<M>;
  }>
) => {
  const { configuration, integration, market, sections } = options;
  const { t, language } = options.translator;
  const model = getBorrowDetailsModel({
    borrowAmount: exactZero(),
    collateralAmount: exactZero(),
    collateralToken: options.collateralToken,
    integration,
    locale: language,
    market,
    networkLogo: networkLogo(configuration, market.network),
    projection: options.projection,
    projectedMaxLtv: options.projectedMaxLtv,
    t,
  });
  const providerName = formatBorrowProviderName(
    integration?.name ?? market.integrationId
  );
  const section = (id: DetailsSection, title: string, content: View.Input<M>) =>
    Disclosure(h, {
      key: `borrow-details-${id}`,
      framed: true,
      title,
      content,
      open: !sections.closed.includes(id),
      onOpenChange: (open) => sections.onToggle(id, open),
    });

  return Stack(h, { gap: 16 }).children(
    AssetHeader(h, {
      title: model.title,
      token: tokenLogo(
        configuration,
        toBorrowNetworkToken({
          network: market.network,
          token: market.loanToken,
        })
      ),
      provider: {
        name: providerName,
        label: providerName,
        src: integration?.metadata.logoURI,
      },
      details: [formatNetworkName(market.network)],
      badges: [{ label: t(`borrow.market_type.${market.type}`) }],
    }),
    MetricGroup(h, {
      columns: 2,
      framed: true,
      metrics: model.metricCards.map((card) => ({
        label: card.label,
        value: card.value,
        caption: card.subValue,
      })),
    }),
    section(
      "about",
      t("borrow.details.about"),
      Text(h, { as: "p", tone: "muted" }).children(
        integration?.metadata.description ??
          t("borrow.details.about_fallback", {
            market: model.title,
            provider: providerName,
          })
      )
    ),
    section(
      "stats",
      t("borrow.details.market_stats"),
      DetailList(h).children(
        model.marketRows.map((row) =>
          DetailRow(h, {
            label: row.label,
            value: row.value,
            tone: row.tone ?? "default",
          }).key(row.id)
        )
      )
    ),
    section(
      "protocol",
      t("borrow.details.protocol"),
      DetailList(h).children(
        model.protocolRows.map((row) =>
          DetailRow(h, {
            label: row.label,
            value: row.value,
            logo: row.logo,
            tone: row.tone ?? "default",
          }).key(row.id)
        ),
        market.poolAddress &&
          DetailRow(h, {
            label: t("borrow.details.pool_address"),
            value: formatAddress(market.poolAddress),
            copyable: {
              value: market.poolAddress,
              label: t("wallet_modal.copy_address"),
              copiedLabel: t("wallet_modal.copied"),
            },
          }).key("pool-address")
      )
    )
  );
};

/** The entry form's details pane: the live selection, with catalog states. */
export const borrowEntryDetails = <M>(
  h: Html.H<M>,
  options: Readonly<{
    configuration: WidgetConfig;
    translator: Translator;
    view: BorrowEntryView;
    sections: DetailsSections<M>;
    onRetry: M;
  }>
) => {
  const { t } = options.translator;
  const { integrationsView, marketsView, selectedMarket } = options.view;

  if (marketsView._tag === "Loading" || integrationsView._tag === "Loading") {
    return borrowDetailsSkeleton(h);
  }
  if (marketsView._tag === "Failed" || integrationsView._tag === "Failed") {
    return ErrorState(h, {
      fill: true,
      title: t("borrow.error_title"),
      body: t("borrow.error_description"),
      action: { label: t("shared.retry"), onPress: options.onRetry },
    });
  }
  if (selectedMarket === null) {
    return EmptyState(h, {
      title: t("borrow.details.empty_title"),
      body: t("borrow.details.empty_description"),
    });
  }
  return borrowMarketDetails(h, {
    configuration: options.configuration,
    translator: options.translator,
    collateralToken:
      options.view.walletBalances?.selectedCollateralToken?.collateralToken ??
      null,
    integration: options.view.selectedIntegration,
    market: selectedMarket,
    projection: options.view.projection,
    sections: options.sections,
  });
};
