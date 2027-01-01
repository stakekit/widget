import { describe, expect, it } from "@effect/vitest";
import { Context, Effect, Fiber, Layer, Schema } from "effect";
import { FetchHttpClient } from "effect/http";

import {
  ActionId as BorrowActionId,
  TransactionId as BorrowTransactionId,
} from "../../../src/domain/borrow/ids.ts";
import {
  SignedTransactionPayload,
  TransactionHash,
  TransactionId,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  BorrowOperations,
  YieldOperations,
} from "../../../src/services/api/operations.ts";
import {
  LegacyResourceSource,
  YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import { yieldApiYieldFixture } from "../../fixtures/index.ts";
import { advance, flush } from "../../support/queries.ts";
import { makeTestStakeKitApiLayer } from "../../support/stakekit-api-layer.ts";

const config = {
  apiKey: "test-key",
  baseUrl: "https://api.example.com",
  borrowApiUrl: "https://borrow.example.com",
  yieldsApiUrl: "https://yield.example.com",
};

const address = Schema.decodeSync(WalletAddress)("0xWallet");
const yieldId = Schema.decodeSync(YieldId)("ethereum-eth-native-staking");
const transactionId = Schema.decodeSync(TransactionId)("transaction-1");
const borrowTransactionId = Schema.decodeSync(BorrowTransactionId)(
  "borrow-transaction-1"
);
const borrowActionId = Schema.decodeSync(BorrowActionId)("borrow-action");

type ApiContext = Context.Context<
  | BorrowOperations
  | LegacyResourceSource
  | YieldOperations
  | YieldResourceSource
>;

type ApiCall = {
  readonly name: string;
  readonly run: (context: ApiContext) => Effect.Effect<unknown, unknown>;
};

const writes: ReadonlyArray<ApiCall> = [
  {
    name: "Yield enter Action Preview",
    run: (context) =>
      Context.get(context, YieldOperations).previewAction({
        command: { address, arguments: { amount: "1" }, yieldId },
        intent: "enter",
      }),
  },
  {
    name: "Yield exit Action Preview",
    run: (context) =>
      Context.get(context, YieldOperations).previewAction({
        command: { address, arguments: { amount: "1" }, yieldId },
        intent: "exit",
      }),
  },
  {
    name: "Yield manage Action Preview",
    run: (context) =>
      Context.get(context, YieldOperations).previewAction({
        command: {
          action: "CLAIM_REWARDS",
          address,
          passthrough: "passthrough",
          yieldId,
        },
        intent: "manage",
      }),
  },
  {
    name: "transaction hash submission",
    run: (context) =>
      Context.get(context, YieldOperations).submitTransactionHash({
        payload: { hash: TransactionHash.make("0xhash") },
        transactionId,
      }),
  },
  {
    name: "signed transaction submission",
    run: (context) =>
      Context.get(context, YieldOperations).submitSignedTransaction({
        payload: {
          signedTransaction: SignedTransactionPayload.make("0xsigned"),
        },
        transactionId,
      }),
  },
  {
    name: "Borrow action execution",
    run: (context) =>
      Context.get(context, BorrowOperations).executeAction({
        action: "supply",
        address,
        args: { amount: "1", marketId: "market-1" },
        integrationId: "integration-1",
      } as never),
  },
  {
    name: "Borrow action step",
    run: (context) =>
      Context.get(context, BorrowOperations).stepAction(borrowActionId),
  },
  {
    name: "Borrow transaction submission",
    run: (context) =>
      Context.get(context, BorrowOperations).submitTransaction({
        command: { signedTransaction: "0xsigned" } as never,
        transactionId: borrowTransactionId,
      }),
  },
];

const reads: ReadonlyArray<ApiCall> = [
  {
    name: "Health read",
    run: (context) => Context.get(context, YieldResourceSource).getHealth,
  },
  {
    name: "POST-shaped token price read",
    run: (context) =>
      Context.get(context, LegacyResourceSource).getPrices({
        currency: "USD",
        tokenList: [yieldApiYieldFixture().token],
      }),
  },
  {
    name: "POST-shaped aggregate yield balance read",
    run: (context) =>
      Context.get(context, YieldResourceSource).getPositions({
        queries: [{ address, network: "ethereum" }],
      }),
  },
  {
    name: "transaction status read",
    run: (context) =>
      Context.get(context, YieldOperations).getTransactionStatus({
        transactionId,
      }),
  },
  {
    name: "Borrow action lookup",
    run: (context) =>
      Context.get(context, BorrowOperations).getAction(borrowActionId),
  },
];

// Which failures are transient is Effect's `retryTransient`; what this checks
// is which client, read or write, each operation sends through.
const countRequests = (call: ApiCall) =>
  Effect.gen(function* () {
    const context = yield* Layer.build(makeTestStakeKitApiLayer(config));
    let requests = 0;
    const fetch: typeof globalThis.fetch = () => {
      requests += 1;
      return Promise.resolve(
        new Response(JSON.stringify({ message: "unavailable" }), {
          headers: { "content-type": "application/json" },
          status: 503,
        })
      );
    };

    const fiber = yield* call
      .run(context)
      .pipe(
        Effect.flip,
        Effect.provideService(FetchHttpClient.Fetch, fetch),
        Effect.forkScoped
      );
    // One step per possible retry: a delay only starts once its request ends.
    for (const _ of [1, 2, 3]) yield* advance("5 seconds");
    yield* Fiber.join(fiber);

    return requests;
  }).pipe(Effect.scoped);

/** The Health read against an API that answers with `responses` in turn. */
const readHealth = (responses: ReadonlyArray<() => Promise<Response>>) =>
  Effect.gen(function* () {
    const context = yield* Layer.build(makeTestStakeKitApiLayer(config));
    let requests = 0;
    const fetch: typeof globalThis.fetch = () => {
      const respond = responses[Math.min(requests, responses.length - 1)];
      requests += 1;
      return respond ? respond() : Promise.reject(new Error("no response"));
    };
    const fiber = yield* Context.get(
      context,
      YieldResourceSource
    ).getHealth.pipe(
      Effect.result,
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.forkScoped
    );
    yield* flush;
    return { fiber, requests: () => requests };
  });

const failing =
  (status: number, headers: Record<string, string> = {}) =>
  () =>
    Promise.resolve(
      Response.json({ message: "unavailable" }, { headers, status })
    );
const healthy = () =>
  Promise.resolve(
    Response.json({ status: "OK", timestamp: "2026-07-23T00:00:00.000Z" })
  );

describe("API transport retries", () => {
  for (const write of writes) {
    it.effect(`sends ${write.name} once on a 503`, () =>
      Effect.gen(function* () {
        expect(yield* countRequests(write)).toBe(1);
      })
    );
  }

  for (const read of reads) {
    it.effect(`retries ${read.name} on a 503`, () =>
      Effect.gen(function* () {
        expect(yield* countRequests(read)).toBe(4);
      })
    );
  }

  it.effect.each([
    { failure: "a 502", respond: failing(502) },
    { failure: "a 429", respond: failing(429) },
    {
      failure: "a dropped connection",
      respond: () => Promise.reject<Response>(new TypeError("Failed to fetch")),
    },
  ])("outlasts a second of $failure", ({ respond }) =>
    Effect.gen(function* () {
      const read = yield* readHealth([respond, respond, respond, healthy]);
      expect(read.requests()).toBe(1);

      yield* advance("200 millis");
      expect(read.requests()).toBe(1);

      for (const _ of [1, 2, 3]) yield* advance("1 second");
      expect(read.requests()).toBeGreaterThan(1);
      yield* advance("1 second");

      expect(yield* Fiber.join(read.fiber)).toMatchObject({
        _tag: "Success",
        success: { status: "OK" },
      });
      expect(read.requests()).toBe(4);
    })
  );

  it.effect("waits as long as a short Retry-After asks", () =>
    Effect.gen(function* () {
      const read = yield* readHealth([
        failing(429, { "retry-after": "5" }),
        healthy,
      ]);

      yield* advance("4900 millis");
      expect(read.requests()).toBe(1);
      yield* advance("100 millis");

      expect(yield* Fiber.join(read.fiber)).toMatchObject({ _tag: "Success" });
      expect(read.requests()).toBe(2);
    })
  );

  it.effect("fails at once when Retry-After asks for longer than the cap", () =>
    Effect.gen(function* () {
      const read = yield* readHealth([
        failing(429, { "retry-after": "60" }),
        healthy,
      ]);

      expect(yield* Fiber.join(read.fiber)).toMatchObject({ _tag: "Failure" });
      expect(read.requests()).toBe(1);
    })
  );
});
