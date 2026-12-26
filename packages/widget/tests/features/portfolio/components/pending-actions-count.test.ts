import { describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Story } from "effect/ui/testing";

import {
  PendingActionsCount,
  PendingActionsCountEvents,
} from "../../../../src/features/portfolio/components/pending-actions-count.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  disconnectedNormalizedWalletState,
  type NormalizedWalletState,
} from "../../../../src/services/wallet/wallet-state.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import {
  ledgerLiveTron,
  lockedBalance,
  otherTronWallet,
  rewardsBalance,
  tronBalance,
  tronPosition,
  withdrawableBalance,
} from "../../../support/tron-wallets.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { earnPosition } from "./positions-fixtures.ts";

const scopeOf = (wallet: NormalizedWalletState = connectedWallet()) =>
  Option.getOrThrow(Option.fromNullishOr(walletScopeFromState(wallet)));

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
        .emitted(
          PendingActionsCountEvents.Counted({ scope: scopeOf(), count: 1 })
        )
        .loaded("positions", walletPositions([earnPosition()]))
        .emitted(
          PendingActionsCountEvents.Counted({ scope: scopeOf(), count: 0 })
        );
    })
  );

  it.effect("says whose positions it counted as the wallet changes", () =>
    Effect.gen(function* () {
      const other = connectedWallet({
        address: "0x2222222222222222222222222222222222222222",
      });
      const s = yield* Story.make(PendingActionsCount, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .loaded(
          "positions",
          walletPositions([earnPosition({ type: "locked" })])
        )
        .emitted(
          PendingActionsCountEvents.Counted({ scope: scopeOf(), count: 1 })
        )
        .shared(WalletKey, walletShare(other))
        .loaded("positions", walletPositions([earnPosition()]))
        .emitted(
          PendingActionsCountEvents.Counted({
            scope: scopeOf(other),
            count: 0,
          })
        );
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
        .emitted(
          PendingActionsCountEvents.Counted({ scope: scopeOf(), count: 1 })
        );
    })
  );

  it.effect.each([
    {
      name: "a withdrawal in Ledger Live",
      wallet: ledgerLiveTron,
      balances: [withdrawableBalance],
      count: 0,
    },
    {
      name: "a withdrawal in another wallet",
      wallet: otherTronWallet,
      balances: [withdrawableBalance],
      count: 1,
    },
    {
      name: "a locked stake Ledger Live can only unlock",
      wallet: ledgerLiveTron,
      balances: [
        tronBalance({
          amount: "0.5",
          type: "locked",
          pendingActions: [
            {
              intent: "manage",
              passthrough: "unlock_locked",
              type: "UNLOCK_LOCKED",
            },
          ],
        }),
      ],
      count: 0,
    },
    {
      name: "a locked stake Ledger Live can vote with",
      wallet: ledgerLiveTron,
      balances: [lockedBalance("25")],
      count: 1,
    },
    {
      name: "rewards to claim in Ledger Live",
      wallet: ledgerLiveTron,
      balances: [rewardsBalance],
      count: 1,
    },
  ])(
    "counts only what the wallet can sign on Tron: $name",
    ({ wallet, balances, count }) =>
      Effect.gen(function* () {
        const s = yield* Story.make(PendingActionsCount, {});
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, wallet)
          .loaded("positions", walletPositions([tronPosition(balances)]))
          .emitted(
            PendingActionsCountEvents.Counted({
              scope: scopeOf(wallet.connection),
              count,
            })
          );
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
