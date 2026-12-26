import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { toPositionsData } from "../../../domain/portfolio/positions.ts";
import {
  borrowPositionsOf,
  borrowPositionsQueries,
} from "../../../queries/borrow-positions/borrow-positions.ts";
import { Box } from "../../../ui/index.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { pendingActionsCount } from "../model/positions-list.ts";
import { toPositionItems } from "../model/positions.ts";
import { portfolioBorrowOwner, positionsQueries } from "./positions-source.ts";

const PendingActionsCountMessage = UiSchema.TaggedEnum({ Changed: {} });

export const PendingActionsCountEvents = UiSchema.TaggedEnum({
  Counted: { count: Schema.Number },
});

/**
 * Counts the positions that ask for the user's attention, for the Manage
 * tab: Earn positions with an action or rewards to claim, and borrow
 * positions in the caution or danger risk band. It shows nothing; it tells
 * its parent the count (`Counted`) whenever a source changed, also as it
 * mounts over cached results, so a parent that outlives it keeps it true.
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
      const earn = Option.match(AsyncResult.value($.queries.positions), {
        onNone: () => [],
        onSome: ({ items }) =>
          toPositionItems(
            toPositionsData(items),
            $.reads.instance.configuration.hostProfile.earnPresentation.zerion
          ),
      });
      const borrow = Option.match(
        AsyncResult.value(borrowPositionsOf($.queries)),
        { onNone: () => [], onSome: ({ items }) => items }
      );
      return $.emit(
        PendingActionsCountEvents.Counted({
          count: pendingActionsCount(earn, borrow),
        })
      );
    },
  },
  // It shows nothing.
  view: (h) => Box(h),
});
