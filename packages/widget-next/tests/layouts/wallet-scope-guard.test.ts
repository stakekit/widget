import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import { CompactRoute, DashboardRoute } from "../../src/layouts/routes.ts";
import {
  compactWalletGuards,
  dashboardWalletGuards,
  guardWalletScope,
} from "../../src/layouts/wallet-scope-guard.ts";
import { walletScopeFromState } from "../../src/services/wallet/wallet-scope-adapter.ts";
import { connectedWallet } from "../support/wallet.ts";

const scopeOf = (wallet: Parameters<typeof walletScopeFromState>[0]) => {
  const scope = walletScopeFromState(wallet);
  if (scope === null) throw new Error("no scope");
  return scope;
};
const first = scopeOf(connectedWallet());
const second = scopeOf(
  connectedWallet({ address: "0x2222222222222222222222222222222222222222" })
);
const guarded = { group: "yield", fallback: "fallback" } as const;

describe("guardWalletScope", () => {
  it("keeps a guarded route for the wallet it started with", () => {
    assert.deepStrictEqual(guardWalletScope(guarded, null, first), {
      owner: first,
      leaveFor: null,
    });
  });

  it("leaves a guarded route for its fallback without a wallet", () => {
    assert.strictEqual(
      guardWalletScope(guarded, null, null).leaveFor,
      "fallback"
    );
    assert.strictEqual(
      guardWalletScope(guarded, first, null).leaveFor,
      "fallback"
    );
  });

  it("leaves when another owner connects", () => {
    assert.strictEqual(
      guardWalletScope(guarded, first, second).leaveFor,
      "fallback"
    );
  });

  it("keeps the route while the same owner connects again or refreshes its addresses", () => {
    const connecting = walletScopeFromState({
      ...connectedWallet(),
      status: "connecting",
    });
    const refreshed = scopeOf({
      ...connectedWallet(),
      additionalAddresses: {
        binanceBeaconAddress: Schema.decodeSync(WalletAddress)("bnb-refreshed"),
      },
    });

    assert.isNull(guardWalletScope(guarded, first, connecting).leaveFor);
    assert.isNull(guardWalletScope(guarded, first, refreshed).leaveFor);
  });

  it("guards nothing off its routes", () => {
    assert.deepStrictEqual(guardWalletScope(undefined, first, null), {
      owner: null,
      leaveFor: null,
    });
  });
});

describe("the Layouts' wallet-scope routes", () => {
  it("sends Compact stake flows and positions to Earn, action details to Activity", () => {
    assert.deepStrictEqual(
      compactWalletGuards.EarnReview?.fallback,
      CompactRoute.Earn()
    );
    assert.deepStrictEqual(
      compactWalletGuards.PositionDetails?.fallback,
      CompactRoute.Earn()
    );
    assert.strictEqual(
      compactWalletGuards.PositionExitSteps?.group,
      compactWalletGuards.EarnReview?.group
    );
    assert.deepStrictEqual(
      compactWalletGuards.ActivityAction?.fallback,
      CompactRoute.Activity()
    );
    assert.isUndefined(compactWalletGuards.Positions);
  });

  it("sends Dashboard positions to Manage and keeps the stake flow apart", () => {
    assert.deepStrictEqual(
      dashboardWalletGuards.PositionDetails?.fallback,
      DashboardRoute.Positions()
    );
    assert.deepStrictEqual(
      dashboardWalletGuards.EarnSteps?.fallback,
      DashboardRoute.Earn()
    );
    assert.notStrictEqual(
      dashboardWalletGuards.EarnSteps?.group,
      dashboardWalletGuards.PositionDetails?.group
    );
    assert.deepStrictEqual(
      dashboardWalletGuards.BorrowSteps?.fallback,
      DashboardRoute.Borrow()
    );
    assert.isUndefined(dashboardWalletGuards.Earn);
  });
});
