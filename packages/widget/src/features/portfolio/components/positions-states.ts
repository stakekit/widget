import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import {
  type WalletScopeKey,
  walletScopeOwnerId,
} from "../../../domain/wallet/wallet-scope.ts";
import { toPresentable } from "../../../shared/effect/async-result.ts";
import {
  Button,
  EmptyState,
  ErrorState,
  ListSkeleton,
  Notice,
} from "../../../ui/index.ts";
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
