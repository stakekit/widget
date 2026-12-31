import BigNumber from "bignumber.js";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import {
  projectYieldEntry,
  type YieldEntryContext,
} from "../../../../src/features/yield-entry/index.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { unreachable } from "../../../support/queries.ts";
import {
  ledgerLiveTron,
  lockedBalance,
  otherTronWallet,
  rewardsBalance,
  tronLiquidStaking,
  tronPosition,
  tronStaking,
  votedBalance,
  withdrawableBalance,
} from "../../../support/tron-wallets.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { entryInput } from "./entry-fixture.ts";

type Positions = YieldEntryContext["queries"]["positions"];

const holding = (...balances: Parameters<typeof tronPosition>[0]) =>
  AsyncResult.success(walletPositions([tronPosition(balances)]));

const nothingHeld = AsyncResult.success(walletPositions([]));

/** 100 TRX typed, with 500 available. */
const entry = ({
  positions = nothingHeld,
  wallet = ledgerLiveTron,
  yieldDto = tronStaking,
}: Readonly<{
  /** Null before the first read. */
  positions?: Positions | null;
  wallet?: typeof ledgerLiveTron;
  yieldDto?: typeof tronStaking;
}>) =>
  projectYieldEntry({
    ...entryInput({
      amount: "100",
      availableAmount: new BigNumber(500),
      yieldDto,
    }),
    validators: [Schema.decodeSync(EarnValidator)(yieldApiValidatorFixture())],
    wallet,
    queries: positions === null ? {} : { positions },
  });

describe("An entry the wallet signs wrongly", () => {
  it.each([
    ["voted", holding(votedBalance)],
    ["locked", holding(lockedBalance("25"))],
  ])("refuses to add to a %s Tron stake in Ledger Live", (_, positions) => {
    const { form, simulations } = entry({ positions });
    expect(form.cta).toMatchObject({
      _tag: "Submit",
      disabled: true,
      loading: false,
      blocker: "WalletUnsupported",
    });
    expect(form.walletLimit).toEqual({
      reason: "top_up",
      wallet: "Ledger Live",
    });
    expect(form.submission._tag).toBe("Unavailable");
    expect(simulations).toEqual({ fee: null, reserve: null });
  });

  it.each([
    ["nothing", nothingHeld],
    ["only TRX no longer staked", holding(withdrawableBalance, rewardsBalance)],
    // The API counts votes in whole TRX.
    ["less than one vote", holding(lockedBalance("0.5"))],
  ])("starts a first Tron stake over %s", (_, positions) => {
    const { form } = entry({ positions });
    expect(form.walletLimit).toBeNull();
    expect(form.submission._tag).toBe("StartYieldFlow");
  });

  it("refuses a Tron yield whose every step is a contract call", () => {
    const { form } = entry({ yieldDto: tronLiquidStaking });
    expect(form.cta).toMatchObject({ blocker: "WalletUnsupported" });
    expect(form.walletLimit).toMatchObject({ reason: "yield" });
    expect(form.submission._tag).toBe("Unavailable");
  });

  it("waits for a current read of the wallet's positions", () => {
    for (const positions of [
      null,
      AsyncResult.initial(true),
      AsyncResult.waiting(nothingHeld),
    ]) {
      const { form } = entry({ positions });
      expect(form.cta).toMatchObject({ disabled: true, loading: true });
      expect(form.submission._tag).toBe("Unavailable");
    }
  });

  it("says the positions couldn't be read", () => {
    for (const positions of [
      AsyncResult.fail(unreachable("positions")),
      AsyncResult.fail(unreachable("positions"), {
        previousSuccess: Option.some(nothingHeld),
      }),
      AsyncResult.success(walletPositions([], { unseen: [tronStaking.id] })),
    ]) {
      const { form } = entry({ positions });
      expect(form.cta).toMatchObject({
        disabled: true,
        loading: false,
        blocker: "PositionUnavailable",
      });
      expect(form.submission._tag).toBe("Unavailable");
    }
  });

  it("leaves the same stake alone in another wallet", () => {
    for (const positions of [holding(votedBalance), null]) {
      const { form } = entry({ positions, wallet: otherTronWallet });
      expect(form.walletLimit).toBeNull();
      expect(form.submission._tag).toBe("StartYieldFlow");
    }
    expect(
      entry({ wallet: otherTronWallet, yieldDto: tronLiquidStaking }).form
        .submission._tag
    ).toBe("StartYieldFlow");
  });

  it("leaves Ledger Live's other networks alone", () => {
    const { form } = entry({
      yieldDto: yieldApiYieldFixture(),
      positions: null,
      wallet: walletShare({
        ...connectedWallet(),
        connector: ledgerLiveTron.connection.connector!,
        isLedgerLive: true,
      }),
    });
    expect(form.submission._tag).toBe("StartYieldFlow");
  });
});
