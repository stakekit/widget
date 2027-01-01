import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { toPositionsData } from "../../../domain/portfolio/positions.ts";
import { WalletScopeKeySchema } from "../../../domain/wallet/wallet-scope.ts";
import {
  borrowPositionsOf,
  borrowPositionsQueries,
} from "../../../queries/borrow-positions/borrow-positions.ts";
import { heldEarnPositions } from "../../../queries/earn-positions/earn-positions.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
import { Box } from "../../../ui/index.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { pendingActionsCount } from "../model/positions-list.ts";
import { toPositionItems } from "../model/positions.ts";
import {
  portfolioBorrowOwner,
  positionsQueries,
  walletScope,
} from "./positions-source.ts";

const PendingActionsCountMessage = UiSchema.TaggedEnum({ Changed: {} });

export const PendingActionsCountEvents = UiSchema.TaggedEnum({
  Counted: { scope: WalletScopeKeySchema, count: Schema.Number },
});

/**
 * Counts the positions that ask for the user's attention, for the Manage
 * tab: Earn positions with an action the wallet can sign, and borrow
 * positions in the caution or danger risk band. It shows nothing; it tells
 * its parent the count and whose positions it counted (`Counted`) whenever a
 * source changed, also as it mounts over cached results. A wallet leaving
 * changes no source, so a parent shows the count for that wallet only.
 */
export const PendingActionsCount = Html.component({
  name: "PendingActionsCount",
  model: Schema.Null,
  message: PendingActionsCountMessage,
  events: PendingActionsCountEvents,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
  queries: {
    positions: {
      ...positionsQueries.positions,
      onChange: () => PendingActionsCountMessage.Changed(),
    },
    ...borrowPositionsQueries(portfolioBorrowOwner, () =>
      PendingActionsCountMessage.Changed()
    ),
  },
}).make({
  init: () => null,
  update: {
    Changed: ($) => {
      const scope = walletScope($.reads.wallet);
      if (scope === null) return $.model;
      const earn = toPositionItems(
        toPositionsData(heldEarnPositions($.queries.positions)),
        $.reads.instance.configuration.hostProfile.prioritizePendingClaims,
        yieldActionSupport($.reads.wallet.connection)
      );
      const borrow = Option.match(
        AsyncResult.value(borrowPositionsOf($.queries)),
        { onNone: () => [], onSome: ({ items }) => items }
      );
      return $.emit(
        PendingActionsCountEvents.Counted({
          scope,
          count: pendingActionsCount(earn, borrow),
        })
      );
    },
  },
  // It shows nothing.
  view: (h) => Box(h),
});
