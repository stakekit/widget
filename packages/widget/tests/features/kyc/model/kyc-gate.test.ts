import { Cause, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { WalletAddress } from "../../../../src/domain/identity/identifiers.ts";
import { yieldKycGate } from "../../../../src/features/kyc/model/kyc-gate.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import { unreachable } from "../../../support/queries.ts";

const fixture = yieldApiYieldFixture();
const kycYield = {
  ...fixture,
  mechanics: {
    ...fixture.mechanics,
    requirements: { ...fixture.mechanics.requirements, kycRequired: true },
  },
};

const subject = { address: WalletAddress.make("wallet"), yieldDto: kycYield };
const offline = Cause.fail(unreachable("kyc-status"));

describe("yieldKycGate", () => {
  it("keeps the known KYC status when a status refresh fails", () => {
    const approved = AsyncResult.success({ kycStatus: "approved" as const });
    expect(yieldKycGate(subject, approved)).toMatchObject({
      notice: null,
      blocking: false,
    });

    // A failed refresh keeps the value it had.
    const refreshFailed = AsyncResult.failureWithPrevious(offline, {
      previous: Option.some(approved),
    });
    expect(yieldKycGate(subject, refreshFailed)).toMatchObject({
      notice: null,
      blocking: false,
      checking: false,
    });
  });

  it("is unknown when the first status read fails", () => {
    expect(yieldKycGate(subject, AsyncResult.failure(offline))).toMatchObject({
      notice: { state: "unknown" },
      blocking: true,
      checking: false,
    });
  });
});
