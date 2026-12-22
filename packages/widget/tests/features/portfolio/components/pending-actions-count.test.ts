import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";

import {
  PendingActionsCount,
  PendingActionsCountEvents,
} from "../../../../src/features/portfolio/components/pending-actions-count.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { disconnectedNormalizedWalletState } from "../../../../src/services/wallet/wallet-state.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { earnPosition } from "./positions-fixtures.ts";

describe("PendingActionsCount", () => {
  it.effect("counts the positions asking for action as they load", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PendingActionsCount, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .loaded(
          "positions",
          walletPositions([earnPosition({ type: "locked" })])
        )
        .emitted(PendingActionsCountEvents.Counted({ count: 1 }))
        .loaded("positions", walletPositions([earnPosition()]))
        .emitted(PendingActionsCountEvents.Counted({ count: 0 }));
    })
  );

  it.effect("still counts a position it couldn't check again", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PendingActionsCount, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .loaded(
          "positions",
          walletPositions([], { kept: [earnPosition({ type: "locked" })] })
        )
        .emitted(PendingActionsCountEvents.Counted({ count: 1 }));
    })
  );

  it.effect("reads nothing without a wallet", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PendingActionsCount, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(disconnectedNormalizedWalletState))
        .expectNone();
    })
  );
});
