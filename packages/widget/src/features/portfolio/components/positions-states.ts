import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import type { BorrowPositions } from "../../../domain/borrow/borrow-positions.ts";
import {
  type WalletScopeKey,
  walletScopeOwnerId,
} from "../../../domain/wallet/wallet-scope.ts";
import { toPresentable } from "../../../shared/effect/async-result.ts";
import { formatList } from "../../../shared/lib/formatters.ts";
import {
  Button,
  EmptyState,
  ErrorState,
  ListSkeleton,
  Notice,
  Stack,
} from "../../../ui/index.ts";
import { formatBorrowProviderName } from "../../borrow-presentation/index.ts";
import { ConnectWalletState } from "../../wallet/views.ts";
import type { PositionsPageState } from "../model/positions-page.ts";
import type { PositionsSources } from "./positions-source.ts";

/** The Manage list while its first load runs: rows shaped like positions. */
export const PositionsSkeleton = <M>(h: Html.H<M>, t: TFunction) =>
  ListSkeleton(h, {
    testId: "positions-skeleton",
    label: t("positions.loading"),
  });

/**
 * The Manage summary and list's Loading Region, one per Wallet Scope Owner:
 * another owner starts it afresh.
 */
export const managePageRegionKey = (scope: WalletScopeKey) =>
  `manage:${walletScopeOwnerId(scope)}`;

/**
 * Whether the Manage summary and list hold for their first load: until the
 * Earn positions and their Yields load. Never hold back ready Borrow rows
 * for metadata only the Earn rows need.
 */
export const managePageLoading = (
  page: PositionsPageState<unknown>,
  sources: PositionsSources
) =>
  page._tag === "Loading" ||
  (AsyncResult.getOrElse(sources.earn, () => []).length > 0 &&
    toPresentable(sources.yields)._tag === "Loading" &&
    !(
      sources.borrow?.positions._tag === "Ready" &&
      sources.borrow.positions.value.length > 0
    ));

/** No positions yet: it leads to Earn. */
export const PositionsEmpty = <M>(
  h: Html.H<M>,
  { t, onStartEarning }: Readonly<{ t: TFunction; onStartEarning: M }>
) =>
  EmptyState(h, {
    fill: true,
    testId: "positions-empty",
    icon: "LayersIcon",
    title: t("positions.empty_title"),
    body: t("positions.empty_description"),
    action: { label: t("shared.start_earning"), onPress: onStartEarning },
  });

/** No wallet: positions show once one connects. */
export const PositionsConnectWallet = <M>(h: Html.H<M>, title: string) =>
  ConnectWalletState(h, {
    key: "positions-connect-wallet",
    props: { title, testId: "positions-connect-wallet" },
  });

/** The positions failed to load with nothing to show: retry them here. */
export const PositionsLoadFailed = <M>(
  h: Html.H<M>,
  { t, onRetry }: Readonly<{ t: TFunction; onRetry: M }>
) =>
  ErrorState(h, {
    fill: true,
    testId: "positions-error",
    title: t("positions.load_failed_title"),
    body: t("shared.load_failed_description"),
    action: { label: t("shared.retry"), onPress: onRetry },
  });

/**
 * What the Earn positions leave open: the yields the API couldn't check, by
 * name, since the wallet may hold none of them, and the positions' own Yields
 * when their list failed. Null when there is nothing to say.
 */
export const EarnPositionsNotices = <M>(
  h: Html.H<M>,
  {
    completeness,
    t,
    locale,
    onRetry,
  }: Readonly<{
    completeness: PositionsSources["completeness"];
    t: TFunction;
    locale: string;
    onRetry: M;
  }>
) => {
  if (completeness === null) return null;
  const { unchecked, yieldsFailed } = completeness;
  if (unchecked.count === 0 && !yieldsFailed) return null;
  const retry = () =>
    Button(h, { size: "sm", label: t("shared.retry"), onPress: onRetry });
  const notShown = t("positions.unchecked_body");
  return Stack(h, { gap: 8 }).children(
    unchecked.count > 0 &&
      Notice(h, {
        tone: "warning",
        testId: "positions-unchecked",
        title: t("positions.unchecked_title", { count: unchecked.count }),
        body:
          unchecked.names === null
            ? notShown
            : `${uncheckedNames(unchecked.names, unchecked.count, t, locale)}. ${notShown}`,
        actions: [retry()],
      }),
    yieldsFailed &&
      Notice(h, {
        tone: "warning",
        testId: "positions-details-error",
        body: t("positions.details_error"),
        actions: [retry()],
      })
  );
};

/**
 * The borrow integrations the API couldn't read, by name: positions there are
 * as last read, or unknown. Null when every one was read.
 */
export const BorrowPositionsNotice = <M>(
  h: Html.H<M>,
  {
    borrow,
    t,
    locale,
    onRetry,
  }: Readonly<{
    borrow: PositionsSources["borrow"];
    t: TFunction;
    locale: string;
    onRetry: M;
  }>
) =>
  borrow === null || borrow.unchecked.length === 0
    ? null
    : Notice(h, {
        tone: "warning",
        testId: "borrow-positions-unchecked",
        title: borrowUncheckedTitle(borrow.unchecked, t, locale),
        body: t("positions.borrow_unchecked_body"),
        actions: [
          Button(h, { size: "sm", label: t("shared.retry"), onPress: onRetry }),
        ],
      });

/** The unchecked integrations by name, or how many when none has one. */
const borrowUncheckedTitle = (
  unchecked: BorrowPositions["unchecked"],
  t: TFunction,
  locale: string
) => {
  const names = unchecked.flatMap(({ name }) =>
    name === null ? [] : [formatBorrowProviderName(name)]
  );
  return names.length === 0
    ? t("positions.borrow_unchecked_count", { count: unchecked.length })
    : t("positions.borrow_unchecked_title", {
        names: uncheckedNames(names, unchecked.length, t, locale),
      });
};

const uncheckedNames = (
  names: ReadonlyArray<string>,
  count: number,
  t: TFunction,
  locale: string
) => {
  const more = count - names.length;
  return formatList(
    more > 0
      ? [...names, t("positions.unchecked_more", { count: more })]
      : names,
    locale
  );
};

/** Some positions failed to load; those that loaded stay listed above it. */
export const PositionsPartiallyLoaded = <M>(
  h: Html.H<M>,
  { t, onRetry }: Readonly<{ t: TFunction; onRetry: M }>
) =>
  Notice(h, {
    tone: "warning",
    testId: "positions-partial-error",
    body: t("positions.partial_error"),
    actions: [
      Button(h, { size: "sm", label: t("shared.retry"), onPress: onRetry }),
    ],
  });
