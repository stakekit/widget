import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option, Stream } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { Query } from "effect/ui";
import { mainnet } from "viem/chains";

import type { YieldAction } from "../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../src/domain/earn/external-request.ts";
import {
  ExternalRequestId,
  TransactionId,
  WalletAddress,
} from "../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../src/domain/wallet/wallet-scope.ts";
import type { SKWallet } from "../../src/public-api/types.ts";
import {
  queryCacheLayer,
  walletScopeOwnerArgs,
} from "../../src/queries/conventions.ts";
import {
  PendingExternalRequests,
  pendingExternalRequestsLayer,
} from "../../src/queries/pending-external-requests/pending-external-requests.ts";
import { ExternalRequests } from "../../src/services/external-requests/external-requests.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../fixtures/index.ts";
import { makeConnectedWalletState } from "../fixtures/wallet-state.ts";
import {
  advance,
  flush,
  unreachable,
  yieldResourceSourceLayer,
} from "../support/queries.ts";
import { makeTransactionWorkflowTestKit } from "../support/transaction-workflow-test-kit.ts";
import { widgetConfigLayer } from "../support/widget-config.ts";

const scope = new WalletScopeKey({
  address: WalletAddress.make("0x0000000000000000000000000000000000000001"),
  network: "ethereum",
});
const request = (externalId: string) =>
  yieldApiActionFixture({
    id: `action-${externalId}`,
    address: scope.address,
    transactions: [
      yieldApiTransactionFixture({
        id: `tx-${externalId}`,
        external: ExternalRequest.cases.Pending.make({ id: externalId }),
      }),
    ],
  });

const observer = Effect.fnUntraced(function* (
  getTransactionStatus: NonNullable<SKWallet["getTransactionStatus"]>,
  /** What Yield lists; null while it can't be reached. */
  actions: () => ReadonlyArray<YieldAction> | null
) {
  const visibility = Query.makeSignal();
  const wallet = makeConnectedWalletState(scope);
  const kit = yield* makeTransactionWorkflowTestKit({
    initialWalletState: {
      ...wallet,
      connection: { ...wallet.connection, chain: mainnet },
    },
  });
  const config = widgetConfigLayer({
    apiKey: "test-key",
    variant: "default",
    externalProviders: {
      type: "generic",
      currentAddress: scope.address,
      currentChain: mainnet.id,
      provider: {
        getTransactionStatus,
        switchChain: async () => {},
        signMessage: async () => ({ type: "cancelled" }) as const,
        sendTransaction: async () => ({ type: "cancelled" }) as const,
      },
    },
  });
  return {
    layer: pendingExternalRequestsLayer.pipe(
      Layer.provideMerge([
        kit.layer,
        yieldResourceSourceLayer({
          listActivity: () =>
            Effect.suspend(() => {
              const items = actions();
              return items === null
                ? Effect.fail(unreachable("yield-activity"))
                : Effect.succeed({
                    items,
                    total: items.length,
                    offset: 0,
                    limit: 50,
                  });
            }),
        }),
        config,
        queryCacheLayer.pipe(Layer.provide(Reactivity.layer)),
        Layer.succeed(Query.Visibility, visibility),
      ])
    ),
    events: kit.events.publishedEvents,
    setVisible: visibility.set,
  };
});

const snapshot = PendingExternalRequests.get({
  owner: walletScopeOwnerArgs(scope),
});

/** Waits for the first list of requests, however long the layers take to start. */
const listed = PendingExternalRequests.changes({
  owner: walletScopeOwnerArgs(scope),
}).pipe(
  Stream.filter((result) =>
    Option.exists(
      AsyncResult.value(result),
      ({ actions }) => actions.length > 0
    )
  ),
  Stream.runHead
);

describe("Pending External Transaction Requests", () => {
  it.effect(
    "keeps the host's last progress while Yield or the host can't be read, until the host denies the request",
    () =>
      Effect.gen(function* () {
        const progress = {
          approved: true,
          approvals: { received: 2, required: 2 },
        };
        const { approved: _, ...shared } = progress;
        const host = vi
          .fn<NonNullable<SKWallet["getTransactionStatus"]>>()
          .mockResolvedValueOnce({ status: "approved", ...shared })
          .mockRejectedValueOnce(new Error("host offline"))
          .mockResolvedValue({ status: "not_found" });
        let actions: ReadonlyArray<YieldAction> | null = [request("held")];
        const { layer } = yield* observer(host, () => actions);
        yield* Effect.gen(function* () {
          yield* listed;
          expect((yield* snapshot).progress.get("tx-held")).toEqual(progress);

          // The host fails, then its request waits out the backoff.
          yield* advance("30 seconds");
          expect(host).toHaveBeenCalledTimes(2);
          expect((yield* snapshot).progress.get("tx-held")).toEqual(progress);
          yield* advance("30 seconds");
          expect((yield* snapshot).progress.get("tx-held")).toEqual(progress);

          actions = null;
          yield* advance("30 seconds");
          const offline = yield* snapshot;
          expect(offline.actions.map(({ id }) => id)).toEqual(["action-held"]);
          expect(offline.progress.get("tx-held")).toEqual(progress);

          actions = [request("held")];
          yield* advance("2 minutes");
          expect(host).toHaveBeenCalledTimes(3);
          expect((yield* snapshot).progress.size).toBe(0);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "polls a request Steps waits for every three seconds for a minute, then every thirty",
    () =>
      Effect.gen(function* () {
        let reads = 0;
        const { layer } = yield* observer(
          async () => ({ status: "pending" }),
          () => {
            reads += 1;
            return [request("held")];
          }
        );
        yield* Effect.gen(function* () {
          yield* listed;
          const requests = yield* ExternalRequests;
          yield* Effect.forkScoped(
            requests.awaitOutcome(
              TransactionId.make("tx-held"),
              ExternalRequestId.make("held"),
              () => Effect.void
            )
          );
          yield* flush;

          const readsOver = Effect.fnUntraced(function* (seconds: number) {
            const before = reads;
            for (let elapsed = 0; elapsed < seconds; elapsed += 3) {
              yield* advance("3 seconds");
            }
            return reads - before;
          });
          expect(yield* readsOver(30)).toBe(10);
          yield* readsOver(60);
          expect(yield* readsOver(60)).toBe(2);
        }).pipe(Effect.scoped, Effect.provide(layer));
      })
  );

  it.effect(
    "polls nothing while the page is hidden, and at once when it shows again",
    () =>
      Effect.gen(function* () {
        let reads = 0;
        const { layer, setVisible } = yield* observer(
          async () => ({ status: "pending" }),
          () => {
            reads += 1;
            return [request("held")];
          }
        );
        yield* Effect.gen(function* () {
          yield* listed;
          expect(reads).toBe(1);
          setVisible(false);
          for (let i = 0; i < 4; i++) yield* advance("30 seconds");
          expect(reads).toBe(1);
          setVisible(true);
          yield* flush;
          expect(reads).toBe(2);
          yield* advance("30 seconds");
          expect(reads).toBe(3);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "backs off a missing request without slowing down another wallet request",
    () =>
      Effect.gen(function* () {
        const missing = vi.fn(async () => ({ status: "not_found" }) as const);
        const available = vi.fn(async () => ({ status: "pending" }) as const);
        const actions = [request("missing"), request("available")];
        const { layer } = yield* observer(
          (id) => (id === "missing" ? missing() : available()),
          () => actions
        );
        yield* Effect.gen(function* () {
          yield* flush;
          yield* advance("30 seconds");
          const { actions: held, progress } = yield* snapshot;
          expect(held.map((action) => action.id)).toEqual([
            "action-missing",
            "action-available",
          ]);
          expect([...progress.keys()]).toEqual(["tx-available"]);
          expect(missing).toHaveBeenCalledTimes(1);
          expect(available).toHaveBeenCalledTimes(2);
          yield* advance("30 seconds");
          expect(missing).toHaveBeenCalledTimes(2);
          expect(available).toHaveBeenCalledTimes(3);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "invalidates the open receipt when an external step becomes ready after broadcast",
    () =>
      Effect.gen(function* () {
        const ready = yieldApiActionFixture({
          address: scope.address,
          status: "WAITING_FOR_NEXT",
          transactions: [
            yieldApiTransactionFixture({
              status: "CONFIRMED",
              external: ExternalRequest.cases.Broadcast.make({ id: "host-1" }),
            }),
            yieldApiTransactionFixture({
              stepIndex: 1,
              unsignedTransaction: "next",
            }),
          ],
        });
        const actions: Array<typeof ready> = [];
        const { layer, events } = yield* observer(
          async () => ({ status: "pending" }) as const,
          () => actions
        );
        yield* Effect.gen(function* () {
          yield* flush;
          expect(yield* events).toEqual([]);
          actions.push(ready);
          yield* advance("30 seconds");
          expect(yield* events).toMatchObject([
            {
              _tag: "TransactionWorkflowResourcesChanged",
              owner: walletScopeOwnerArgs(scope),
            },
          ]);
          yield* advance("30 seconds");
          expect(yield* events).toHaveLength(1);
        }).pipe(Effect.provide(layer));
      })
  );
});
