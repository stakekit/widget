import { Route } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import type { UnmanagedBalance } from "../../../domain/borrow/borrow-positions.ts";
import type { MarketPosition } from "../../../domain/borrow/market-position.ts";
import type { YieldCategory } from "../../../domain/earn/contract.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import {
  borrowRoutes,
  yieldRoutes,
} from "../../../services/navigation/routes.ts";
import {
  Badge,
  Box,
  Button,
  ListRow,
  Skeleton,
  Stack,
  Text,
  TokenAvatar,
} from "../../../ui/index.ts";
import { networkLogo, tokenLogo } from "../../widget-instance/index.ts";
import {
  borrowPositionRow,
  unmanagedBalanceRow,
  type EarnPositionRow,
  positionToken,
} from "../model/position-row.ts";
import type { PositionItem } from "../model/positions.ts";

/** The badge of a row whose figures are as last read. */
const notUpToDateBadges = <M>(h: Html.H<M>, label: string | undefined) =>
  label === undefined ? [] : [Badge(h, { label, tone: "warning" })];

/** The routes a positions list links to. */
export const PositionsRoute = Route.union({
  Earn: yieldRoutes.Earn,
  Positions: yieldRoutes.Positions,
  PositionDetails: yieldRoutes.PositionDetails,
  BorrowPosition: borrowRoutes.BorrowPosition,
  BorrowPositionReview: borrowRoutes.BorrowPositionReview,
});

type RowCopy = Readonly<{
  t: TFunction;
  locale: string;
  configuration: WidgetConfig;
}>;

/**
 * An Earn position's row, opening the position's page: a stand-in until
 * its Yield loads or turns out unreadable.
 */
export const EarnPositionListItem = <M>(
  h: Html.H<M>,
  {
    item,
    integrationData,
    row,
    configuration,
    onOpen,
    onIntent,
  }: Readonly<{
    item: PositionItem;
    /** The position's Yield, null until it loads or when it can't be read. */
    integrationData: EarnYieldWithProvider | null;
    /** The row as it shows, null until its Yield settles. */
    row: EarnPositionRow | null;
    configuration: WidgetConfig;
    onOpen: M;
    onIntent: M;
  }>
) => {
  if (row === null) {
    return Box(h, { paddingBlock: 4 }).children(
      Skeleton(h, { shape: "rect", height: "lg" })
    );
  }
  // The primary Value Token labels the total.
  const token = positionToken(item) ?? integrationData?.token;
  const logo =
    token === undefined
      ? { name: row.title }
      : tokenLogo(
          configuration,
          token,
          integrationData === null
            ? undefined
            : {
                metadata: {
                  logoURI: integrationData.metadata.logoURI,
                  name: integrationData.metadata.name,
                  provider: integrationData.provider,
                },
              }
        );
  const badges = [
    ...notUpToDateBadges(h, row.notUpToDate),
    ...(row.campaignBadge
      ? [
          Badge(h, {
            label: row.campaignBadge.label,
            tone: row.campaignBadge.tone,
          }),
        ]
      : []),
  ];
  return Box(h, { paddingBlock: 4 }).children(
    ListRow(h, {
      link: {
        href: PositionsRoute.PositionDetails.href({
          params: {
            integrationId: item.integrationId,
            balanceId: item.balanceId,
          },
        }),
        onPress: onOpen,
        onIntent,
      },
      leading: TokenAvatar(h, {
        ...logo,
        key: `earn:${item.integrationId}:${item.balanceId}`,
      }),
      title: row.title,
      subtitle: row.subtitle,
      status: row.status,
      // A narrow row keeps its room for the title and the value; success is
      // for gains only, so zero or an unknown rate reads muted.
      figure:
        row.rewardRate === undefined
          ? undefined
          : {
              text: row.rewardRate.text,
              tone: row.rewardRate.isPositive ? "success" : "muted",
              from: "sm",
            },
      value: row.value,
      subvalue: row.subvalue,
      details: row.details.length > 0 ? row.details : undefined,
      badges: badges.length > 0 ? badges : undefined,
    })
  );
};

/** A borrow position's row, opening the position's page. */
export const BorrowPositionListItem = <M>(
  h: Html.H<M>,
  { t, locale, configuration }: RowCopy,
  {
    position,
    onOpen,
    onIntent,
  }: Readonly<{
    position: MarketPosition;
    onOpen: M;
    onIntent: M;
  }>
) => {
  const row = borrowPositionRow({ position, t, locale });
  const badges = notUpToDateBadges(h, row.notUpToDate);
  return Box(h, { paddingBlock: 4 }).children(
    ListRow(h, {
      link: {
        href: PositionsRoute.BorrowPosition.href({
          params: { marketId: position.id },
        }),
        onPress: onOpen,
        onIntent,
      },
      leading: TokenAvatar(h, {
        ...tokenLogo(configuration, row.headerToken),
        key: `borrow:${position.id}`,
      }),
      title: row.title,
      subtitle: row.subtitle,
      status: row.status,
      // A borrow rate is a cost, not a positive rate, so it stays neutral;
      // a narrow row keeps its room for the title and the value.
      figure: { text: row.borrowApy, from: "sm" },
      value: row.value,
      subvalue: row.subvalue,
      badges: badges.length > 0 ? badges : undefined,
    })
  );
};

/**
 * A balance without its market: no page to open, but with a way out of a
 * closed market it has a button for it, `exit`.
 */
export const UnmanagedBalanceListItem = <M>(
  h: Html.H<M>,
  { t, locale, configuration }: RowCopy,
  unmanaged: UnmanagedBalance,
  exit?: M
) => {
  const row = unmanagedBalanceRow({ unmanaged, t, locale });
  const badges = notUpToDateBadges(h, row.notUpToDate);
  return Box(h, { paddingBlock: 4 }).children(
    ListRow(h, {
      leading: TokenAvatar(h, {
        name: row.title,
        networkSrc: networkLogo(configuration, unmanaged.network) ?? undefined,
      }),
      title: row.title,
      subtitle: row.subtitle,
      value: row.value,
      subvalue: row.subvalue,
      note: { text: row.note, tone: "warning" },
      trailing:
        exit !== undefined &&
        Button(h, {
          size: "sm",
          label: t(
            unmanaged.side === "debt"
              ? "borrow.review_page.titles.repay"
              : "borrow.review_page.titles.withdraw",
            { symbol: unmanaged.balance.tokenSymbol }
          ),
          onPress: exit,
        }),
      badges: badges.length > 0 ? badges : undefined,
    })
  );
};

/** A Yield category's heading in the Dashboard list, with its count. */
export const PositionsSectionHeader = <M>(
  h: Html.H<M>,
  t: TFunction,
  {
    category,
    count,
  }: Readonly<{ category: YieldCategory | "borrow"; count: number }>
) =>
  Box(h, { paddingBlock: 8 }).children(
    Stack(h, {
      direction: "row",
      align: "center",
      justify: "between",
      gap: 8,
    }).children(
      Text(h, { variant: "overline", tone: "muted" }).children(
        t(`positions.sections.${category}`)
      ),
      Text(h, { variant: "caption", tone: "muted", numeric: true }).children(
        String(count)
      )
    )
  );
