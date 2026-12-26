import { DateTime } from "effect";
import { describe, expect, it } from "vitest";

import {
  isContinuableYieldAction,
  nextYieldStep,
} from "../../../src/domain/activity/action-capabilities.ts";
import type { ActionTransaction } from "../../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../../src/domain/earn/external-request.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import type { WalletScopeOwner } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";

const owner: WalletScopeOwner = {
  address: WalletAddress.make("0xAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCd"),
  network: "ethereum",
};
const createdAt = DateTime.makeUnsafe("2026-08-01T10:00:00.000Z");
/** Thirty days after the action was created. */
const monthLater = DateTime.makeUnsafe("2026-08-31T10:00:00.000Z");
const hash = `0x${"ab".repeat(32)}`;

const broadcastExternally = yieldApiTransactionFixture({
  id: "approval",
  stepIndex: 0,
  status: "CONFIRMED",
  hash: hash as never,
  external: ExternalRequest.cases.Broadcast.make({ id: "workspace:request-1" }),
});
const held = ExternalRequest.cases.Pending.make({ id: "workspace:request-2" });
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
        id: "workspace:request-2",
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
      expect(isContinuableYieldAction(expired, owner, monthLater)).toBe(false);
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
        owner,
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
    expect(
      isContinuableYieldAction(expiringAt(monthLater), owner, monthLater)
    ).toBe(false);
    expect(
      nextYieldStep(
        expiringAt(DateTime.add(monthLater, { minutes: 1 })),
        monthLater
      )._tag
    ).toBe("Signable");
  });

  it("expires an ordinary Solana step 60 seconds after its creation, but not one an External Request ran", () => {
    const step = yieldApiTransactionFixture({
      ...nextStep,
      createdAt,
      network: "solana",
    });
    const sent = yieldApiTransactionFixture({
      ...broadcastExternally,
      external: null,
    });
    const at = (seconds: number, first: ActionTransaction) => {
      const waiting = action([first, step]);
      const now = DateTime.add(createdAt, { seconds });
      return [
        nextYieldStep(waiting, now)._tag,
        isContinuableYieldAction(waiting, owner, now),
      ];
    };

    expect(at(60, sent)).toEqual(["Signable", true]);
    expect(at(61, sent)).toEqual(["Expired", false]);
    expect(at(61, broadcastExternally)).toEqual(["Signable", true]);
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
        owner,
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
        owner,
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

    expect(isContinuableYieldAction(ordinary, owner, monthLater)).toBe(false);
  });

  it("does not continue an ordinary action whose next step expired", () => {
    const hourLater = DateTime.add(createdAt, { hours: 1 });
    const expiringAt = (expiresAt: DateTime.Utc) =>
      action([yieldApiTransactionFixture({ ...nextStep, expiresAt })]);

    expect(
      isContinuableYieldAction(
        expiringAt(DateTime.add(hourLater, { minutes: 1 })),
        owner,
        hourLater
      )
    ).toBe(true);
    expect(
      isContinuableYieldAction(expiringAt(hourLater), owner, hourLater)
    ).toBe(false);
  });

  it("does not continue while an External Request holds the next step", () => {
    const pending = yieldApiTransactionFixture({
      ...nextStep,
      external: held,
    });

    expect(
      isContinuableYieldAction(
        action([broadcastExternally, pending]),
        owner,
        DateTime.makeUnsafe("2026-08-01T11:00:00.000Z")
      )
    ).toBe(false);
  });

  it.each([
    ["no address", "ethereum", owner.address, undefined, true],
    ["its owner", "ethereum", owner.address, owner.address, true],
    [
      "its owner in other letter case",
      "ethereum",
      owner.address,
      owner.address.toLowerCase(),
      true,
    ],
    [
      "another address",
      "ethereum",
      owner.address,
      "0x0000000000000000000000000000000000000002",
      false,
    ],
    ["its owner on Solana", "solana", "SoLaNaOwner", "SoLaNaOwner", true],
    [
      "an address differing in letter case on Solana",
      "solana",
      "SoLaNaOwner",
      "solanaowner",
      false,
    ],
  ] as const)(
    "tells whether an action that pays %s continues",
    (_case, network, address, receiverAddress, continues) => {
      const waiting = yieldApiActionFixture({
        createdAt,
        status: "WAITING_FOR_NEXT",
        rawArguments:
          receiverAddress === undefined
            ? { amount: "1" }
            : { amount: "1", receiverAddress },
        transactions: [nextStep],
      });

      expect(
        isContinuableYieldAction(
          waiting,
          { address: WalletAddress.make(address), network },
          DateTime.add(createdAt, { hours: 1 })
        )
      ).toBe(continues);
    }
  );
});
