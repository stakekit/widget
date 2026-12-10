import { Cause, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { yieldKycGate } from "../../../../src/features/yield-summary/model/kyc-gate.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";

const fixture = yieldApiYieldFixture();
const kycYield = {
  ...fixture,
  mechanics: {
    ...fixture.mechanics,
    requirements: { ...fixture.mechanics.requirements, kycRequired: true },
  },
};

const offline = Cause.fail(new Error("offline"));

describe("yieldKycGate", () => {
  it("keeps the known KYC status when a status refresh fails", () => {
    const approved = AsyncResult.success({ kycStatus: "approved" as const });
    expect(
      yieldKycGate({ enabled: true, result: approved, yieldDto: kycYield })
    ).toMatchObject({ gate: { state: "pass" }, blocking: false });

    // A failed refresh keeps the value it had.
    const refreshFailed = AsyncResult.failureWithPrevious(offline, {
      previous: Option.some(approved),
    });
    expect(
      yieldKycGate({ enabled: true, result: refreshFailed, yieldDto: kycYield })
    ).toMatchObject({ gate: { state: "pass" }, blocking: false });
  });

  it("is unknown when the first status read fails", () => {
    expect(
      yieldKycGate({
        enabled: true,
        result: AsyncResult.failure(offline),
        yieldDto: kycYield,
      }).gate.state
    ).toBe("unknown");
  });
});
