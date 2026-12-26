import { Cause, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { WalletAddress } from "../../../../src/domain/identity/identifiers.ts";
import {
  kycStatusArgs,
  yieldKycGate,
} from "../../../../src/features/kyc/model/kyc-gate.ts";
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

describe("kycStatusArgs", () => {
  const args = (network: typeof kycYield.network, address: string) =>
    kycStatusArgs({
      address: WalletAddress.make(address),
      yieldDto: { ...kycYield, network },
    })?.address;

  it("names an EVM wallet the same however its address is cased", () => {
    expect(args("ethereum", "0xAbC")).toBe("0xabc");
    expect(args("ethereum", "0xabc")).toBe("0xabc");
  });

  it("keeps the address's case on other networks", () => {
    expect(args("solana", "AbC")).toBe("AbC");
  });
});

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

  it("reads an approved status again without a notice, while Review can wait for it", () => {
    const refreshing = AsyncResult.waiting(
      AsyncResult.success({ kycStatus: "approved" as const })
    );
    expect(yieldKycGate(subject, refreshing)).toEqual({
      notice: null,
      blocking: false,
      checking: true,
      loading: false,
    });
  });

  it.each([
    ["no status was read yet", AsyncResult.initial(true), null],
    [
      "the last status blocks",
      AsyncResult.waiting(
        AsyncResult.success({ kycStatus: "pending" as const })
      ),
      "pending",
    ],
  ])("says that it checks while %s", (_, result, state) => {
    expect(yieldKycGate(subject, result)).toMatchObject({
      notice: { state, checking: true },
      blocking: true,
      checking: true,
    });
  });

  it("is unknown when the first status read fails", () => {
    expect(yieldKycGate(subject, AsyncResult.failure(offline))).toMatchObject({
      notice: { state: "unknown", checking: false },
      blocking: true,
      checking: false,
    });
  });
});
