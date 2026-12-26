import { describe, expect, it } from "@effect/vitest";
import BigNumber from "bignumber.js";
import { Effect, Logger, References, Schema } from "effect";

import {
  ActionTransactionReceipt,
  PendingAction,
  TransactionGasEstimateJson,
  YieldAction,
} from "../../../src/domain/earn/action-models.ts";
import {
  yieldApiActionDtoFixture,
  yieldApiTransactionDtoFixture,
} from "../../fixtures/index.ts";

const transaction = yieldApiTransactionDtoFixture({
  gasEstimate: JSON.stringify({
    amount: "0.01",
    token: {
      decimals: 18,
      name: "Ethereum",
      network: "ethereum",
      symbol: "ETH",
    },
  }),
  id: "transaction-1",
  network: "ethereum",
});

const action = yieldApiActionDtoFixture({
  address: "0xWallet",
  id: "action-1",
  transactions: [transaction],
  yieldId: "ethereum-eth-native-staking",
});

describe("action application schemas", () => {
  it("rejects a request's status without its ID, which would read as signable", () => {
    const orphaned = { ...transaction, externalStatus: "PENDING" as const };

    expect(() =>
      Schema.decodeSync(YieldAction)({ ...action, transactions: [orphaned] })
    ).toThrow(/externalStatus only with externalId/);
    expect(() =>
      Schema.decodeSync(ActionTransactionReceipt)({ ...orphaned, hash: null })
    ).toThrow(/externalStatus only with externalId/);
  });

  it("reads an external ID as long as the API takes, in code points", () => {
    const externalId = "𝄞".repeat(255);
    const [decoded] = Schema.decodeSync(YieldAction)({
      ...action,
      transactions: [{ ...transaction, externalId, externalStatus: "PENDING" }],
    }).transactions;

    expect(decoded?.external).toEqual({ _tag: "Pending", id: externalId });
  });

  it.each(["", "x".repeat(256)])(
    "never resumes a request with an invalid external ID",
    (externalId) => {
      expect(() =>
        Schema.decodeSync(YieldAction)({
          ...action,
          transactions: [
            { ...transaction, externalId, externalStatus: "PENDING" },
          ],
        })
      ).toThrow();
    }
  );

  it.each([
    [{}, null, null],
    [{ externalId: "host-1" }, null, { _tag: "Pending", id: "host-1" }],
    [
      { externalId: "host-1", externalStatus: "PENDING" },
      null,
      { _tag: "Pending", id: "host-1" },
    ],
    // Yield has no hash to confirm yet.
    [
      { externalId: "host-1", externalStatus: "BROADCASTED" },
      null,
      { _tag: "Pending", id: "host-1" },
    ],
    [
      { externalId: "host-1", externalStatus: "BROADCASTED" },
      "0xhash",
      { _tag: "Broadcast", id: "host-1" },
    ],
    [
      { externalId: "host-1", externalStatus: "REJECTED" },
      null,
      { _tag: "Ended", id: "host-1", outcome: "REJECTED" },
    ],
    // Evidence of a broadcast supersedes the host's report.
    [
      { externalId: "host-1", externalStatus: "CANCELLED" },
      "0xhash",
      { _tag: "Broadcast", id: "host-1" },
    ],
  ] as const)(
    "reads the External Request of %o with hash %s",
    (request, hash, external) => {
      const read = { ...transaction, ...request, hash };
      const [decoded] = Schema.decodeSync(YieldAction)({
        ...action,
        transactions: [read],
      }).transactions;
      expect(decoded?.external).toEqual(external);
      expect(
        Schema.decodeSync(ActionTransactionReceipt)(read).external
      ).toEqual(external);
    }
  );

  it("strictly rejects a malformed nested transaction", () => {
    expect(() =>
      Schema.decodeSync(YieldAction)({
        ...action,
        transactions: [{ ...transaction, id: "" }],
      })
    ).toThrow();
  });

  it.effect("rejects invalid required timestamps", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        Schema.decodeEffect(YieldAction)({
          ...action,
          createdAt: "invalid",
        })
      );

      expect(() => {
        throw failure;
      }).toThrow();
    })
  );

  it.effect(
    "safely clears invalid nullable timestamps and emits structured warnings",
    () =>
      Effect.gen(function* () {
        const annotations: Array<Record<string, unknown>> = [];
        const logger = Logger.make<unknown, void>((options) => {
          annotations.push({
            ...options.fiber.getRef(References.CurrentLogAnnotations),
          });
        });
        const decoded = yield* Schema.decodeEffect(YieldAction)({
          ...action,
          completedAt: "invalid-completion",
          transactions: [
            {
              ...transaction,
              broadcastedAt: "invalid-broadcast",
            },
          ],
        }).pipe(Effect.provide(Logger.layer([logger])));

        expect(decoded.completedAt).toBeNull();
        expect(decoded.transactions[0]?.broadcastedAt).toBeNull();
        expect(annotations).toHaveLength(2);
        expect(annotations).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "api_decode_field_rejection",
              operation: "yield-action",
              field: "completedAt",
            }),
            expect.objectContaining({
              event: "api_decode_field_rejection",
              operation: "yield-action-transaction",
              field: "broadcastedAt",
            }),
          ])
        );
        expect(JSON.stringify(annotations)).not.toContain("invalid-completion");
        expect(JSON.stringify(annotations)).not.toContain("invalid-broadcast");
      })
  );

  it("decodes transaction gas JSON only through Effect Schema", () => {
    const gas = Schema.decodeUnknownSync(TransactionGasEstimateJson)(
      transaction.gasEstimate
    );

    expect(gas.amount).toBeInstanceOf(BigNumber);
    expect(gas.amount.toFixed()).toBe("0.01");
    expect(() =>
      Schema.decodeSync(TransactionGasEstimateJson)("not-json")
    ).toThrow();
  });

  it("decodes Pending Action argument fields without unread metadata", () => {
    const pendingAction = Schema.decodeUnknownSync(PendingAction)({
      intent: "manage",
      passthrough: "claim",
      type: "CLAIM_REWARDS",
      arguments: {
        notes: "Claim before the period ends",
        fields: [
          {
            label: "Amount",
            name: "amount",
            required: true,
            type: "string",
          },
        ],
      },
    });

    expect(pendingAction.arguments).toEqual({
      fields: [{ name: "amount", required: true }],
    });
  });
});
