/**
 * What Complete leads to and when an exit unlocks (ported from the
 * `getYieldFlowPositionBalanceId` and `getYieldFlowExitUnlockDate` cases of
 * the old package's `yield-flow-operations.test.ts`).
 */
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Schema } from "effect";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { BalanceDataKey } from "../../../../src/domain/portfolio/positions.ts";
import {
  exitUnlockDate,
  positionBalanceIdOf,
} from "../../../../src/features/yield-transaction-flow/model/completion.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const validator = (address: string) =>
  Schema.decodeSync(EarnValidator)(yieldApiValidatorFixture({ address }));

const fromEarn = { position: null, validators: [] };

describe("the position Complete leads to", () => {
  it("leads an Earn flow to the yield's default balance", () => {
    expect(positionBalanceIdOf(fromEarn, ["validators", "default"])).toBe(
      "default"
    );
  });

  it("leads an Earn flow to the yield's only balance", () => {
    expect(positionBalanceIdOf(fromEarn, ["validators"])).toBe("validators");
  });

  it("leads nowhere before the portfolio holds the position", () => {
    expect(positionBalanceIdOf(fromEarn, [])).toBeNull();
  });

  it("returns a position page's flow to its own balance while it exists", () => {
    const fromPosition = {
      position: BalanceDataKey.make("default"),
      validators: [],
    };
    expect(positionBalanceIdOf(fromPosition, ["validators", "default"])).toBe(
      "default"
    );
    expect(positionBalanceIdOf(fromPosition, ["validators"])).toBeNull();
  });

  it("hides the position when only another validator's balance remains", () => {
    const exited = validator("0xexited");
    const remaining = validator("0xremaining");
    const flow = { position: null, validators: [exited] };

    expect(
      positionBalanceIdOf(flow, [`validator::${remaining.key}`])
    ).toBeNull();
    expect(positionBalanceIdOf(flow, [`validator::${exited.key}`])).toBe(
      `validator::${exited.key}`
    );
  });

  it("leads a flow over several validators to the one balance left among them", () => {
    const first = validator("0xfirst");
    const second = validator("0xsecond");
    const other = validator("0xother");
    const flow = { position: null, validators: [first, second] };

    expect(
      positionBalanceIdOf(flow, [
        `validator::${first.key}`,
        `validator::${other.key}`,
      ])
    ).toBe(`validator::${first.key}`);
    expect(positionBalanceIdOf(flow, [`validator::${other.key}`])).toBeNull();
  });
});

describe("when an exit unlocks", () => {
  const now = DateTime.makeUnsafe("2026-11-05T12:00:00Z");
  const sixHourCooldown = {
    ...yieldApiYieldFixture(),
    mechanics: {
      ...yieldApiYieldFixture().mechanics,
      cooldownPeriod: { seconds: 6 * 3600 },
    },
  };

  it("prefers the API's date for the exiting balance", () => {
    const apiDate = DateTime.makeUnsafe("2026-11-09T08:00:00Z");
    expect(
      exitUnlockDate({
        balances: [
          {
            date: DateTime.makeUnsafe("2026-11-01T00:00:00Z"),
            type: "exiting",
          },
          { date: apiDate, type: "exiting" },
          { date: DateTime.makeUnsafe("2026-12-01T00:00:00Z"), type: "active" },
        ],
        batched: false,
        completedAt: now,
        yieldDto: sixHourCooldown,
      })
    ).toEqual(apiDate);
  });

  it("falls back to the cooldown to the hour", () => {
    expect(
      exitUnlockDate({
        balances: [],
        batched: false,
        completedAt: now,
        yieldDto: sixHourCooldown,
      })
    ).toEqual(DateTime.makeUnsafe("2026-11-05T18:00:00Z"));
  });

  it("leaves a batched exit or one without a cooldown undated", () => {
    expect(
      exitUnlockDate({
        balances: [],
        batched: true,
        completedAt: now,
        yieldDto: sixHourCooldown,
      })
    ).toBeNull();
    expect(
      exitUnlockDate({
        balances: [],
        batched: false,
        completedAt: now,
        yieldDto: yieldApiYieldFixture(),
      })
    ).toBeNull();
  });
});
