import { DateTime } from "effect";
import { describe, expect, it } from "vitest";

import {
  isContinuableYieldAction,
  nextYieldStep,
} from "../../../src/domain/activity/action-capabilities";
import type { ActionTransaction } from "../../../src/domain/earn/action-models";
import { ExternalRequest } from "../../../src/domain/earn/external-request";
import { ExternalRequestId } from "../../../src/domain/identity/identifiers";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index";

const createdAt = DateTime.makeUnsafe("2026-08-01T10:00:00.000Z");
/** Thirty days after the action was created. */
const monthLater = DateTime.makeUnsafe("2026-08-31T10:00:00.000Z");
const hash = `0x${"ab".repeat(32)}`;

const broadcastExternally = yieldApiTransactionFixture({
  id: "approval",
  stepIndex: 0,
  status: "CONFIRMED",
  hash: hash as never,
  external: ExternalRequest.cases.Broadcast.make({
    id: ExternalRequestId.make("workspace:request-1"),
  }),
});
const held = ExternalRequest.cases.Pending.make({
  id: ExternalRequestId.make("workspace:request-2"),
});
const nextStep = yieldApiTransactionFixture({
  id: "stake",
  stepIndex: 1,
  status: "CREATED",
  unsignedTransaction: "0xpayload",
});

const action = (
  transactions: ReadonlyArray<ActionTransaction>,
  status:
    | "WAITING_FOR_NEXT"
    | "CREATED"
    | "FAILED"
    | "STALE" = "WAITING_FOR_NEXT"
) => yieldApiActionFixture({ createdAt, status, transactions });

describe("nextYieldStep", () => {
  it("offers the next unsent step with its payload after an External Request broadcast", () => {
    expect(
      nextYieldStep(action([nextStep, broadcastExternally]), monthLater)
    ).toEqual({
      _tag: "Signable",
      transaction: nextStep,
    });
  });

  it("never signs a step the host still holds, approved or not", () => {
    const pending = yieldApiTransactionFixture({
      ...nextStep,
      external: held,
    });

    expect(
      nextYieldStep(action([broadcastExternally, pending]), monthLater)
    ).toEqual({
      _tag: "AwaitingExternal",
      externalId: "workspace:request-2",
      transaction: pending,
    });
    // The first step of an action the API has not advanced yet.
    expect(nextYieldStep(action([pending], "CREATED"), monthLater)._tag).toBe(
      "AwaitingExternal"
    );
  });

  it("offers nothing to sign once the host reported an unsuccessful outcome", () => {
    const rejected = yieldApiTransactionFixture({
      ...nextStep,
      external: ExternalRequest.cases.Ended.make({
        id: ExternalRequestId.make("workspace:request-2"),
        outcome: "REJECTED",
      }),
    });

    expect(
      nextYieldStep(action([broadcastExternally, rejected]), monthLater)._tag
    ).toBe("Unavailable");
  });

  it("does not rebuild a step whose payload is missing", () => {
    const missing = yieldApiTransactionFixture({
      ...nextStep,
      unsignedTransaction: null,
    });

    expect(
      nextYieldStep(action([broadcastExternally, missing]), monthLater)._tag
    ).toBe("Unavailable");
  });

  it("requires a new Review once Yield withholds a payload it found expired, even on a slow clock", () => {
    for (const minutes of [-1, 0, 1]) {
      const expired = action([
        broadcastExternally,
        yieldApiTransactionFixture({
          ...nextStep,
          network: "solana",
          unsignedTransaction: null,
          expiresAt: DateTime.add(monthLater, { minutes }),
        }),
      ]);
      expect(nextYieldStep(expired, monthLater)._tag).toBe("Expired");
      expect(isContinuableYieldAction(expired, monthLater)).toBe(false);
    }
  });
  it("keeps a STALE action's held request awaited, never signable", () => {
    const pending = yieldApiTransactionFixture({
      ...nextStep,
      external: held,
    });

    expect(
      nextYieldStep(action([broadcastExternally, pending], "STALE"), monthLater)
        ._tag
    ).toBe("AwaitingExternal");
    expect(
      nextYieldStep(
        action([broadcastExternally, nextStep], "STALE"),
        monthLater
      )._tag
    ).toBe("Unavailable");
  });

  it("refuses a payload whose own expiry passed, as an object or JSON", () => {
    const tron = (expiration: number) => ({
      raw_data: {
        contract: [],
        expiration,
        ref_block_bytes: "00",
        ref_block_hash: "00",
        timestamp: 0,
      },
      raw_data_hex: "00",
      txID: "tx",
      visible: false,
    });
    const at = (
      unsignedTransaction: ActionTransaction["unsignedTransaction"]
    ) =>
      nextYieldStep(
        action([
          broadcastExternally,
          yieldApiTransactionFixture({ ...nextStep, unsignedTransaction }),
        ]),
        monthLater
      )._tag;
    const now = DateTime.toEpochMillis(monthLater);

    expect(at(tron(now))).toBe("Expired");
    expect(at(JSON.stringify(tron(now - 1)))).toBe("Expired");
    expect(at(tron(now + 60_000))).toBe("Signable");
    expect(
      isContinuableYieldAction(
        action([
          broadcastExternally,
          yieldApiTransactionFixture({
            ...nextStep,
            unsignedTransaction: tron(now),
          }),
        ]),
        monthLater
      )
    ).toBe(false);
  });

  it("refuses a payload once the deadline Yield read from it passed", () => {
    const expiringAt = (expiresAt: DateTime.Utc) =>
      action([
        broadcastExternally,
        yieldApiTransactionFixture({ ...nextStep, expiresAt }),
      ]);

    expect(nextYieldStep(expiringAt(monthLater), monthLater)._tag).toBe(
      "Expired"
    );
    expect(isContinuableYieldAction(expiringAt(monthLater), monthLater)).toBe(
      false
    );
    expect(
      nextYieldStep(
        expiringAt(DateTime.add(monthLater, { minutes: 1 })),
        monthLater
      )._tag
    ).toBe("Signable");
  });

  it("offers nothing for an action that ended", () => {
    expect(
      nextYieldStep(
        action([broadcastExternally, nextStep], "FAILED"),
        monthLater
      )._tag
    ).toBe("Unavailable");
  });
});

describe("isContinuableYieldAction", () => {
  it("continues an externally executed action past seven days while its next step is valid", () => {
    expect(
      isContinuableYieldAction(
        action([broadcastExternally, nextStep]),
        monthLater
      )
    ).toBe(true);
    expect(
      isContinuableYieldAction(
        action([
          broadcastExternally,
          yieldApiTransactionFixture({
            ...nextStep,
            unsignedTransaction: null,
          }),
        ]),
        monthLater
      )
    ).toBe(false);
  });

  it("keeps the seven-day limit for other actions", () => {
    const ordinary = action([
      yieldApiTransactionFixture({
        id: "approval",
        stepIndex: 0,
        status: "CONFIRMED",
        hash: hash as never,
      }),
      nextStep,
    ]);

    expect(isContinuableYieldAction(ordinary, monthLater)).toBe(false);
  });

  it("does not continue while an External Request holds the next step", () => {
    const pending = yieldApiTransactionFixture({
      ...nextStep,
      external: held,
    });

    expect(
      isContinuableYieldAction(
        action([broadcastExternally, pending]),
        DateTime.makeUnsafe("2026-08-01T11:00:00.000Z")
      )
    ).toBe(false);
  });
});
