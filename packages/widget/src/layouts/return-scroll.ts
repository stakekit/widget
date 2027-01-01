import { Effect, Schema } from "effect";
import { Command } from "effect/ui";

import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  WalletScopeKeySchema,
  walletScopeOwnerKey,
} from "../domain/wallet/wallet-scope.ts";
import { widgetSectionOf } from "../features/navigation/index.ts";
import { PositionsVisit } from "../features/portfolio/index.ts";
import { HostWindow } from "../services/navigation/router.ts";
import type { DashboardRoute } from "./routes.ts";

const WindowPosition = Schema.Struct({
  left: Schema.Number,
  top: Schema.Number,
});
export type WindowPosition = typeof WindowPosition.Type;
const Surface = Schema.Literals(["positions", "form"]);
export type ScrollSurface = typeof Surface.Type;
export const scrollMessages = {
  OpenedPosition: { visit: PositionsVisit },
  CapturedScroll: { surface: Surface, position: WindowPosition },
};
const CapturedScroll = Schema.TaggedStruct(
  "CapturedScroll",
  scrollMessages.CapturedScroll
);

/** Move the host only once the outgoing page has left. */
export class ScrollToTop extends Command.Service<ScrollToTop>()(
  "@stakekit/widget/layouts/ScrollToTop"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      HostWindow,
      (window) => () => Effect.sync(() => window.scrollTo(0, 0))
    )
  );
}

/** Runs synchronously on the accepted navigation, before the page shrinks. */
export class CaptureScroll extends Command.Service<CaptureScroll>()(
  "@stakekit/widget/layouts/CaptureScroll",
  { args: { surface: Surface }, success: CapturedScroll }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      HostWindow,
      (window) =>
        ({ surface }) =>
          Effect.sync(() =>
            CapturedScroll.make({
              surface,
              position: { left: window.scrollX, top: window.scrollY },
            })
          )
    )
  );
}

/** Two nested returns at most: Review to its form, then position to Manage. */
export const ReturnScroll = Schema.Struct({
  owner: Schema.NullOr(WalletScopeKeySchema),
  visit: Schema.NullOr(PositionsVisit),
  positions: Schema.NullOr(WindowPosition),
  form: Schema.NullOr(WindowPosition),
});
type ReturnScroll = typeof ReturnScroll.Type;

export const emptyScroll = (owner: WalletScopeKey | null): ReturnScroll => ({
  owner,
  visit: null,
  positions: null,
  form: null,
});

export const scrollForOwner = (
  saved: ReturnScroll,
  owner: WalletScopeKey | null
) => {
  if (
    saved.owner === owner ||
    (owner !== null &&
      saved.owner !== null &&
      sameWalletScopeOwner(saved.owner, owner))
  ) {
    return saved;
  }
  return emptyScroll(owner);
};

/** A live account change must reset even a list that never left the screen. */
export const positionsPageKey = (scope: WalletScopeKey | null) => {
  if (scope === null) return "positions";
  const { network, address } = walletScopeOwnerKey(scope);
  return `positions:${network}:${address}`;
};

const reviewsForm = (form: DashboardRoute, review: DashboardRoute) => {
  switch (review._tag) {
    case "EarnReview":
      return form._tag === "Earn";
    case "PositionStakeReview":
    case "PositionExitReview":
    case "PositionManageReview":
      return (
        form._tag === "PositionDetails" &&
        form.params.integrationId === review.params.integrationId &&
        form.params.balanceId === review.params.balanceId
      );
    default:
      return false;
  }
};

/**
 * A position's page, or a Borrow position's Review, which Manage opens at once
 * for a closed market. An open market's returns to its place too.
 */
const opensFromPositions = ({ _tag }: DashboardRoute) =>
  _tag === "PositionDetails" ||
  _tag === "BorrowPosition" ||
  _tag === "BorrowPositionReview";

/** Only whole-page departures move the window. A split keeps both panes in place. */
export const scrollDeparture = (
  from: DashboardRoute,
  to: DashboardRoute
): ScrollSurface | null => {
  if (from._tag === "Positions" && opensFromPositions(to)) return "positions";
  return reviewsForm(from, to) ? "form" : null;
};

/** An unrelated tab, a completion or a new wallet is not a Back navigation. */
export const scrollOnRoute = (
  saved: ReturnScroll,
  from: DashboardRoute,
  to: DashboardRoute
): ReturnScroll => {
  if (reviewsForm(to, from)) return saved;
  if (
    widgetSectionOf(to._tag) !== "manage" ||
    (to._tag === "Positions" && !opensFromPositions(from))
  ) {
    return emptyScroll(saved.owner);
  }
  // Each departure takes a fresh reading unless the host opts out.
  if (from._tag === "Positions" && saved.positions !== null) {
    return { ...saved, positions: null };
  }
  return saved.form === null ? saved : { ...saved, form: null };
};

export const windowReturn = (saved: ReturnScroll, route: DashboardRoute) => {
  if (route._tag === "Positions") return saved.positions;
  if (route._tag === "Earn" || route._tag === "PositionDetails")
    return saved.form;
  return null;
};
