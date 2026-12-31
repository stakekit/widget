import { describe, expect, it, vi } from "@effect/vitest";
import {
  DateTime,
  Deferred,
  Effect,
  Fiber,
  Option,
  Queue,
  Stream,
} from "effect";

import type {
  ActionTransactionReceipt,
  YieldAction,
} from "../../../src/domain/earn/action-models";
import { ExternalRequest } from "../../../src/domain/earn/external-request";
import {
  ExternalRequestId,
  TransactionHash,
  TransactionId,
} from "../../../src/domain/identity/identifiers";
import { countExternalRequests } from "../../../src/features/activity/model/external-requests";
import type {
  SKTransactionStatus,
  SKWallet,
} from "../../../src/public-api/types";
import {
  type ExternalProgress,
  ExternalRequests,
  type ExternalRequestsSnapshot,
} from "../../../src/services/external-requests/external-requests";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index";
import {
  advance,
  currentSnapshot,
  externalRequestsKit,
  firstRead,
  firstReadOf,
  flush,
  heldAction,
  readAfter,
  readIn,
  replaceProvider,
  requestsOwner,
  solanaWallet,
  unreachable,
} from "../../utils/external-requests";

type HostStatus = NonNullable<SKWallet["getTransactionStatus"]>;

const heldTransactionId = TransactionId.make("tx-held");

const pending: HostStatus = async () => ({ status: "pending" });

const hash = TransactionHash.make(`0x${"11".repeat(32)}`);
const broadcastReceipt: ActionTransactionReceipt = {
  error: null,
  explorerUrl: null,
  external: ExternalRequest.cases.Broadcast.make({
    id: ExternalRequestId.make("held"),
  }),
  hash,
  status: "BROADCASTED",
};

/** Waits for `tx-held` as Steps does, queueing the progress it reports. */
const awaitHeld = Effect.gen(function* () {
  const requests = yield* ExternalRequests;
  const progress = yield* Queue.unbounded<ExternalProgress>();
  const outcome = yield* requests
    .awaitOutcome(heldTransactionId, ExternalRequestId.make("held"), (value) =>
      Queue.offer(progress, value).pipe(Effect.asVoid)
    )
    .pipe(Effect.forkScoped);
  return { outcome, progress } as const;
});

describe("ExternalRequests", () => {
  it.effect(
    "keeps the host's last progress while its answer is late or Yield can't be reached",
    () =>
      Effect.gen(function* () {
        const progress = {
          approved: true,
          approvals: { received: 2, required: 2 },
        };
        const host = vi
          .fn<HostStatus>()
          .mockResolvedValueOnce({
            status: "approved",
            approvals: { received: 2, required: 2 },
          })
          .mockReturnValueOnce(Promise.withResolvers<never>().promise)
          .mockResolvedValue({ status: "broadcast", txHash: hash });
        const submitted = vi.fn(() =>
          Effect.fail(unreachable("submit-transaction-hash"))
        );
        let actions: ReadonlyArray<YieldAction> | null = [heldAction("held")];
        const { layer } = yield* externalRequestsKit({
          actions: () => actions,
          getTransactionStatus: host,
          yieldOperations: { submitTransactionHashInBackground: submitted },
        });
        yield* Effect.gen(function* () {
          const first = yield* firstRead;
          expect(first.progress.get(heldTransactionId)).toEqual(progress);

          // The lookup times out, then its request waits out the backoff.
          yield* readIn("30 seconds");
          expect(host).toHaveBeenCalledTimes(2);
          const waiting = yield* readIn("30 seconds");
          expect(waiting.progress.get(heldTransactionId)).toEqual(progress);

          actions = null;
          const offline = yield* readIn("30 seconds");
          expect(offline.actions.map(({ id }) => id)).toEqual(["action-held"]);
          expect(offline.progress.get(heldTransactionId)).toEqual(progress);

          actions = [heldAction("held")];
          const unrecorded = yield* readIn("60 seconds");
          expect(submitted).toHaveBeenCalledTimes(1);
          expect(unrecorded.progress.get(heldTransactionId)).toEqual(progress);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect.each([
    {
      name: "refuses the lookup",
      deny: () => Promise.reject(new Error("Access denied")),
    },
    {
      name: "no longer finds the request",
      deny: async () => ({ status: "not_found" }) as const,
    },
  ])(
    "takes back what the host shared once it $name, and keeps asking",
    ({ deny }) =>
      Effect.gen(function* () {
        const shared = {
          status: "pending",
          approvals: { received: 1, required: 2 },
          url: "https://host.example/requests/held",
        } as const;
        const host = vi
          .fn<HostStatus>()
          .mockResolvedValueOnce(shared)
          .mockImplementationOnce(deny)
          .mockResolvedValue(shared);
        const { layer } = yield* externalRequestsKit({
          actions: () => [heldAction("held")],
          getTransactionStatus: host,
        });
        yield* Effect.gen(function* () {
          const first = yield* firstRead;
          expect(first.progress.get(heldTransactionId)?.url).toBe(shared.url);

          const denied = yield* readIn("30 seconds");
          expect(denied.actions.map(({ id }) => id)).toEqual(["action-held"]);
          expect(denied.progress.size).toBe(0);

          yield* readIn("30 seconds");
          const allowed = yield* readIn("30 seconds");
          expect(host).toHaveBeenCalledTimes(3);
          expect(allowed.progress.get(heldTransactionId)?.url).toBe(shared.url);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect.each([
    { answer: { status: "broadcast", txHash: hash }, name: "broadcast" },
    { answer: { status: "rejected" }, name: "rejection" },
  ] as const)(
    "records a $name again after a first write to Yield that hangs",
    ({ answer }) =>
      Effect.gen(function* () {
        let hangs = true;
        const record = vi.fn(() =>
          Effect.suspend(() =>
            hangs ? Effect.never : Effect.succeed(broadcastReceipt)
          )
        );
        const { layer } = yield* externalRequestsKit({
          actions: () => [heldAction("held")],
          getTransactionStatus: async () => answer,
          yieldOperations: {
            reportExternalTransaction: record,
            submitTransactionHashInBackground: record,
          },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          expect(record).toHaveBeenCalledTimes(1);
          hangs = false;
          yield* readIn("30 seconds");
          const { actions } = yield* readIn("30 seconds");
          expect(record).toHaveBeenCalledTimes(2);
          expect(actions).toEqual([]);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "reads a request Steps waits for every three seconds for a minute, then every thirty",
    () =>
      Effect.gen(function* () {
        let reads = 0;
        const { layer } = yield* externalRequestsKit({
          actions: () => {
            reads += 1;
            return [heldAction("held")];
          },
          getTransactionStatus: pending,
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          yield* readAfter(awaitHeld);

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

  it.effect.each([false, true])(
    "slows down while the wallet has no requests, until one appears or a refresh (new callbacks on each render: %s)",
    (renders) =>
      Effect.gen(function* () {
        let reads = 0;
        let actions: ReadonlyArray<YieldAction> = [];
        const { layer } = yield* externalRequestsKit({
          actions: () => {
            reads += 1;
            return actions;
          },
          getTransactionStatus: pending,
        });
        yield* Effect.gen(function* () {
          const readsOver = Effect.fnUntraced(function* (minutes: number) {
            const before = reads;
            for (let i = 0; i < minutes * 2; i++) {
              if (renders) yield* replaceProvider(async (id) => pending(id));
              yield* advance("30 seconds");
            }
            return reads - before;
          });
          yield* firstRead;
          expect(yield* readsOver(1)).toBe(2);
          yield* readsOver(14);
          expect(yield* readsOver(60)).toBe(12);

          yield* readAfter(
            ExternalRequests.use((requests) => requests.refresh)
          );
          expect(yield* readsOver(1)).toBe(2);

          yield* readsOver(14);
          actions = [heldAction("held")];
          yield* readsOver(5);
          expect(yield* readsOver(5)).toBe(10);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("reads a new wait at its own pace after an idle spell", () =>
    Effect.gen(function* () {
      let reads = 0;
      let actions: ReadonlyArray<YieldAction> | null = [];
      const { layer } = yield* externalRequestsKit({
        actions: () => {
          reads += 1;
          return actions;
        },
        getTransactionStatus: pending,
        yieldOperations: {
          getTransactionStatus: () =>
            Effect.succeed({
              ...broadcastReceipt,
              external: ExternalRequest.cases.Pending.make({
                id: ExternalRequestId.make("held"),
              }),
            }),
        },
      });
      yield* Effect.gen(function* () {
        yield* firstRead;
        for (let i = 0; i < 40; i++) yield* advance("30 seconds");
        actions = null;
        yield* readAfter(awaitHeld);
        const before = reads;
        yield* advance("6 seconds");
        expect(reads - before).toBe(1);
      }).pipe(Effect.scoped, Effect.provide(layer));
    })
  );

  it.effect.each([false, true])(
    "reads nothing while the page is hidden, and at once when it shows again (new callbacks on each render: %s)",
    (renders) =>
      Effect.gen(function* () {
        let reads = 0;
        const { layer, setVisible } = yield* externalRequestsKit({
          actions: () => {
            reads += 1;
            return [heldAction("held")];
          },
          getTransactionStatus: pending,
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          expect(reads).toBe(1);
          yield* setVisible(false);
          for (let i = 0; i < 4; i++) {
            if (renders) yield* replaceProvider(async (id) => pending(id));
            yield* advance("30 seconds");
          }
          expect(reads).toBe(1);
          yield* readAfter(setVisible(true));
          expect(reads).toBe(2);
          yield* readIn("30 seconds");
          expect(reads).toBe(3);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "backs off a missing request without slowing down another, until a refresh",
    () =>
      Effect.gen(function* () {
        const missing = vi.fn<HostStatus>(async () => ({
          status: "not_found",
        }));
        const available = vi.fn(pending);
        const { layer } = yield* externalRequestsKit({
          actions: () => [heldAction("missing"), heldAction("available")],
          getTransactionStatus: (id) =>
            id === "missing" ? missing(id) : available(id),
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          const { actions, progress } = yield* readIn("30 seconds");
          expect(actions.map(({ id }) => id)).toEqual([
            "action-missing",
            "action-available",
          ]);
          expect([...progress.keys()]).toEqual(["tx-available"]);
          expect(missing).toHaveBeenCalledTimes(1);
          expect(available).toHaveBeenCalledTimes(2);
          yield* readIn("30 seconds");
          expect(missing).toHaveBeenCalledTimes(2);
          expect(available).toHaveBeenCalledTimes(3);
          yield* readAfter(
            ExternalRequests.use((requests) => requests.refresh)
          );
          expect(missing).toHaveBeenCalledTimes(3);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "reports a change once when a step becomes ready after a broadcast",
    () =>
      Effect.gen(function* () {
        const ready = yieldApiActionFixture({
          address: requestsOwner.address,
          status: "WAITING_FOR_NEXT",
          transactions: [
            yieldApiTransactionFixture({
              status: "CONFIRMED",
              external: ExternalRequest.cases.Broadcast.make({
                id: ExternalRequestId.make("host-1"),
              }),
            }),
            yieldApiTransactionFixture({
              stepIndex: 1,
              unsignedTransaction: "next",
            }),
          ],
        });
        const actions: Array<typeof ready> = [];
        const { layer, events } = yield* externalRequestsKit({
          actions: () => actions,
          getTransactionStatus: pending,
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          expect(yield* events).toEqual([]);
          actions.push(ready);
          yield* readIn("30 seconds");
          expect(yield* events).toEqual([
            { _tag: "ExternalRequestsChanged", owner: requestsOwner },
          ]);
          yield* readIn("30 seconds");
          expect(yield* events).toHaveLength(1);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("lists an action that went on without a rejected step", () =>
    Effect.gen(function* () {
      const action = yieldApiActionFixture({
        address: requestsOwner.address,
        status: "WAITING_FOR_NEXT",
        transactions: [
          yieldApiTransactionFixture({
            status: "SKIPPED",
            external: ExternalRequest.cases.Ended.make({
              id: ExternalRequestId.make("host-1"),
              outcome: "REJECTED",
            }),
          }),
          yieldApiTransactionFixture({
            stepIndex: 1,
            unsignedTransaction: "next",
          }),
        ],
      });
      const { layer } = yield* externalRequestsKit({
        actions: () => [action],
        getTransactionStatus: pending,
      });
      const { actions } = yield* firstRead.pipe(Effect.provide(layer));
      expect(actions).toEqual([action]);
    })
  );

  it.effect("registers the hash of a request the host broadcast", () =>
    Effect.gen(function* () {
      const submitted = vi.fn((_command: unknown) =>
        Effect.succeed(broadcastReceipt)
      );
      const { layer, events } = yield* externalRequestsKit({
        actions: () => [heldAction("held")],
        getTransactionStatus: async () => ({
          status: "broadcast",
          txHash: hash,
        }),
        yieldOperations: { submitTransactionHashInBackground: submitted },
      });
      yield* Effect.gen(function* () {
        expect((yield* firstRead).actions).toEqual([]);
        expect(submitted.mock.calls).toEqual([
          [{ transactionId: "tx-held", payload: { hash } }],
        ]);
        expect(yield* events).toEqual([
          { _tag: "ExternalRequestsChanged", owner: requestsOwner },
        ]);
      }).pipe(Effect.provide(layer));
    })
  );

  it.effect(
    "reports a recorded broadcast again once the chain confirms it, then stops reading it",
    () =>
      Effect.gen(function* () {
        let actions: ReadonlyArray<YieldAction> = [heldAction("held")];
        let receipt = broadcastReceipt;
        const readReceipt = vi.fn(() => Effect.succeed(receipt));
        const { layer, events } = yield* externalRequestsKit({
          actions: () => actions,
          getTransactionStatus: async () => ({
            status: "broadcast",
            txHash: hash,
          }),
          yieldOperations: {
            getTransactionStatus: readReceipt,
            submitTransactionHashInBackground: () =>
              Effect.sync(() => {
                // Yield no longer lists an action that waits for its last step.
                actions = [];
                return broadcastReceipt;
              }),
          },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          yield* readIn("30 seconds");
          expect(yield* events).toHaveLength(1);

          receipt = { ...broadcastReceipt, status: "CONFIRMED" };
          yield* readIn("30 seconds");
          expect(yield* events).toEqual([
            { _tag: "ExternalRequestsChanged", owner: requestsOwner },
            { _tag: "ExternalRequestsChanged", owner: requestsOwner },
          ]);

          const reads = readReceipt.mock.calls.length;
          yield* readIn("30 seconds");
          expect(readReceipt).toHaveBeenCalledTimes(reads);
          expect(yield* events).toHaveLength(2);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "registers a broadcast after the host passes the same callbacks in a new object",
    () =>
      Effect.gen(function* () {
        const host = vi
          .fn<HostStatus>()
          .mockResolvedValueOnce({ status: "pending" })
          .mockResolvedValue({ status: "broadcast", txHash: hash });
        const submitted = vi.fn(() => Effect.succeed(broadcastReceipt));
        const { layer } = yield* externalRequestsKit({
          actions: () => [heldAction("held")],
          getTransactionStatus: host,
          yieldOperations: { submitTransactionHashInBackground: submitted },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          yield* readAfter(replaceProvider(host));
          expect(host).toHaveBeenCalledTimes(1);

          expect((yield* readIn("30 seconds")).actions).toEqual([]);
          expect(submitted).toHaveBeenCalledTimes(1);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "follows a broadcast reported elsewhere until it fails, whatever provider the host passes",
    () =>
      Effect.gen(function* () {
        let actions: ReadonlyArray<YieldAction> = [heldAction("held")];
        let receipt = broadcastReceipt;
        const { layer, events } = yield* externalRequestsKit({
          actions: () => actions,
          getTransactionStatus: pending,
          yieldOperations: {
            getTransactionStatus: () => Effect.sync(() => receipt),
          },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          actions = [];
          yield* readIn("30 seconds");
          expect(yield* events).toHaveLength(2);

          yield* readAfter(replaceProvider(async () => pending("held")));
          expect(yield* events).toHaveLength(2);
          receipt = { ...broadcastReceipt, status: "FAILED" };
          yield* readIn("30 seconds");
          expect(yield* events).toHaveLength(3);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "asks the host again about a request the list shows again after leaving it out",
    () =>
      Effect.gen(function* () {
        let actions: ReadonlyArray<YieldAction> = [heldAction("held")];
        const host = vi.fn(pending);
        const { layer } = yield* externalRequestsKit({
          actions: () => actions,
          getTransactionStatus: host,
          yieldOperations: {
            // Still under way when the same read would ask the host.
            getTransactionStatus: () =>
              Effect.promise(async () => ({
                ...broadcastReceipt,
                external: ExternalRequest.cases.Pending.make({
                  id: ExternalRequestId.make("held"),
                }),
                hash: null,
                status: "WAITING_FOR_SIGNATURE" as const,
              })),
          },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          actions = [];
          yield* readIn("30 seconds");
          expect(host).toHaveBeenCalledTimes(1);

          actions = [heldAction("held")];
          host.mockResolvedValue({ status: "approved" });
          const { progress } = yield* readIn("30 seconds");
          expect(host).toHaveBeenCalledTimes(2);
          expect(progress.get(heldTransactionId)).toEqual({ approved: true });
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "keeps following a request while the host's answers about others hang",
    () =>
      Effect.gen(function* () {
        let approved = false;
        const hanging = ["1", "2", "3", "4", "5"];
        const { layer } = yield* externalRequestsKit({
          actions: () => [...hanging, "held"].map(heldAction),
          getTransactionStatus: (id) =>
            id === "held"
              ? Promise.resolve({ status: approved ? "approved" : "pending" })
              : Promise.withResolvers<never>().promise,
        });
        yield* Effect.gen(function* () {
          yield* flush;
          const snapshot = yield* currentSnapshot;
          expect(snapshot?.actions).toHaveLength(6);
          expect(snapshot?.progress).toEqual(
            new Map([["tx-held", { approved: false }]])
          );

          // Steps waits: it reads every three seconds, not after the hung ones.
          yield* readAfter(awaitHeld);
          approved = true;
          const { progress } = yield* readIn("3 seconds");
          expect(progress).toEqual(new Map([["tx-held", { approved: true }]]));
        }).pipe(Effect.scoped, Effect.provide(layer));
      })
  );

  it.effect(
    "records an outcome once when the host gives it while the list is read again",
    () =>
      Effect.gen(function* () {
        const answer = Promise.withResolvers<SKTransactionStatus>();
        const listing = Promise.withResolvers<ReadonlyArray<YieldAction>>();
        const listings = [[heldAction("held")], listing.promise];
        const submitted = vi.fn(() => Effect.succeed(broadcastReceipt));
        const { layer } = yield* externalRequestsKit({
          actions: () => listings.shift() ?? [],
          getTransactionStatus: () => answer.promise,
          yieldOperations: {
            getTransactionStatus: () => Effect.succeed(broadcastReceipt),
            submitTransactionHashInBackground: submitted,
          },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          yield* readAfter(
            ExternalRequests.use((requests) => requests.refresh)
          );
          answer.resolve({ status: "broadcast", txHash: hash });
          yield* flush;
          // Yield listed it before it recorded the hash.
          listing.resolve([heldAction("held")]);
          yield* flush;

          expect((yield* currentSnapshot)?.actions).toEqual([]);
          expect(submitted).toHaveBeenCalledTimes(1);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "reports no change when the host passes another provider for the same requests",
    () =>
      Effect.gen(function* () {
        const { layer, events } = yield* externalRequestsKit({
          actions: () => [heldAction("held")],
          getTransactionStatus: pending,
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          expect(yield* events).toHaveLength(1);
          for (let received = 0; received < 3; received++) {
            const approvals = { received, required: 3 };
            yield* replaceProvider(async () => ({
              status: "pending",
              approvals,
            }));
            const { progress } = yield* readIn("30 seconds");
            expect(progress.get(heldTransactionId)).toEqual({
              approved: false,
              approvals,
            });
          }
          expect(yield* events).toHaveLength(1);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "keeps showing the owner's requests and their progress until a new provider answers",
    () =>
      Effect.gen(function* () {
        const { layer } = yield* externalRequestsKit({
          actions: () => [heldAction("held")],
          getTransactionStatus: async () => ({ status: "approved" }),
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          const seen: Array<ExternalRequestsSnapshot | null> = [];
          const requests = yield* ExternalRequests;
          yield* requests.snapshots(requestsOwner).pipe(
            Stream.runForEach((snapshot) =>
              Effect.sync(() => seen.push(snapshot))
            ),
            Effect.forkScoped
          );
          yield* flush;
          seen.length = 0;

          yield* replaceProvider(() => Promise.withResolvers<never>().promise);
          yield* readIn("30 seconds");
          expect(seen.length).toBeGreaterThan(0);
          for (const snapshot of seen) {
            expect(snapshot?.actions.map(({ id }) => id)).toEqual([
              "action-held",
            ]);
            expect(snapshot?.progress.get(heldTransactionId)).toEqual({
              approved: true,
            });
          }
        }).pipe(Effect.scoped, Effect.provide(layer));
      })
  );

  it.effect(
    "keeps following a request while another transaction's receipt read hangs, and reads that again",
    () =>
      Effect.gen(function* () {
        let actions = [heldAction("held"), heldAction("sent")];
        let approved = false;
        const readReceipt = vi.fn(() => Effect.never);
        const { layer } = yield* externalRequestsKit({
          actions: () => actions,
          getTransactionStatus: async () => ({
            status: approved ? "approved" : "pending",
          }),
          yieldOperations: { getTransactionStatus: readReceipt },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          // Broadcast elsewhere: its receipt is read from now on.
          actions = [heldAction("held")];
          yield* readIn("30 seconds");
          expect(readReceipt).toHaveBeenCalledTimes(1);

          approved = true;
          const { progress } = yield* readIn("30 seconds");
          expect(progress.get(heldTransactionId)).toEqual({ approved: true });
          yield* readIn("30 seconds");
          expect(readReceipt.mock.calls.length).toBeGreaterThan(1);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("reads the list again after a read of it that hangs", () =>
    Effect.gen(function* () {
      let hangs = false;
      let approved = false;
      const { layer } = yield* externalRequestsKit({
        actions: () =>
          hangs ? Promise.withResolvers<never>().promise : [heldAction("held")],
        getTransactionStatus: async () => ({
          status: approved ? "approved" : "pending",
        }),
      });
      yield* Effect.gen(function* () {
        yield* firstRead;
        hangs = true;
        yield* readIn("30 seconds");
        hangs = false;
        approved = true;
        yield* readIn("30 seconds");
        // Counted as a failed read, it is followed by a backoff.
        const { progress } = yield* readIn("60 seconds");
        expect(progress.get(heldTransactionId)).toEqual({ approved: true });
      }).pipe(Effect.provide(layer));
    })
  );

  it.effect(
    "publishes one event for the requests one read finds broadcast, and one for those it finds confirmed",
    () =>
      Effect.gen(function* () {
        let actions = ["1", "2", "3", "4", "5"].map(heldAction);
        let receipt = broadcastReceipt;
        const { layer, events } = yield* externalRequestsKit({
          actions: () => actions,
          getTransactionStatus: async () => ({
            status: "broadcast",
            txHash: hash,
          }),
          yieldOperations: {
            getTransactionStatus: () => Effect.sync(() => receipt),
            submitTransactionHashInBackground: ({ transactionId }) =>
              Effect.promise(async () => {
                // Each answer takes its own time.
                for (let i = 0; i < Number(transactionId.at(-1)); i++)
                  await Promise.resolve();
                return broadcastReceipt;
              }),
          },
        });
        yield* Effect.gen(function* () {
          expect((yield* firstRead).actions).toEqual([]);
          expect(yield* events).toHaveLength(1);

          actions = [];
          receipt = { ...broadcastReceipt, status: "CONFIRMED" };
          yield* readIn("30 seconds");
          expect(yield* events).toHaveLength(2);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "publishes the outcomes of one read together while another lookup hangs",
    () =>
      Effect.gen(function* () {
        const { layer, events } = yield* externalRequestsKit({
          actions: () => ["hung", "1", "2", "3"].map(heldAction),
          getTransactionStatus: (id) =>
            id === "hung"
              ? Promise.withResolvers<never>().promise
              : Promise.resolve({ status: "broadcast", txHash: hash }),
          yieldOperations: {
            submitTransactionHashInBackground: () =>
              Effect.succeed(broadcastReceipt),
          },
        });
        yield* Effect.gen(function* () {
          const { actions } = yield* firstRead;
          expect(actions.map(({ id }) => id)).toEqual(["action-hung"]);
          yield* advance("2 seconds");
          expect(yield* events).toEqual([
            { _tag: "ExternalRequestsChanged", owner: requestsOwner },
          ]);
        }).pipe(Effect.provide(layer));
      })
  );

  describe("a Solana action's next step", () => {
    const { scope: owner } = solanaWallet;
    const step = yieldApiTransactionFixture({
      id: "tx-next",
      network: "solana",
      stepIndex: 1,
      unsignedTransaction: "next",
    });
    /** As Yield lists it: whether its blockhash expired is not checked. */
    const listed = yieldApiActionFixture({
      id: "action-next",
      address: owner.address,
      status: "WAITING_FOR_NEXT",
      transactions: [
        yieldApiTransactionFixture({
          network: "solana",
          stepIndex: 0,
          status: "CONFIRMED",
          external: ExternalRequest.cases.Broadcast.make({
            id: ExternalRequestId.make("host-1"),
          }),
        }),
        step,
      ],
    });
    /** As Yield's own read of the action gives it once the blockhash expired. */
    const expired = {
      ...listed,
      transactions: [
        ...listed.transactions.slice(0, 1),
        {
          ...step,
          unsignedTransaction: null,
          expiresAt: DateTime.makeUnsafe(0),
        },
      ],
    };
    const ready = Effect.gen(function* () {
      const now = yield* DateTime.now;
      return countExternalRequests(yield* firstReadOf(owner), now).ready;
    });

    it.effect("is ready until its blockhash expires, then read no more", () =>
      Effect.gen(function* () {
        let detail: YieldAction = listed;
        const read = vi.fn(() => Effect.sync(() => Option.some(detail)));
        const { layer } = yield* externalRequestsKit({
          actions: () => [listed],
          getActivityAction: read,
          getTransactionStatus: pending,
          wallet: solanaWallet,
        });
        yield* Effect.gen(function* () {
          expect(yield* ready).toBe(1);
          detail = expired;
          yield* advance("30 seconds");
          expect(yield* ready).toBe(0);

          const reads = read.mock.calls.length;
          yield* advance("30 seconds");
          expect(yield* ready).toBe(0);
          expect(read).toHaveBeenCalledTimes(reads);
        }).pipe(Effect.provide(layer));
      })
    );

    it.effect(
      "is not ready while its check hangs, which holds back no other request",
      () =>
        Effect.gen(function* () {
          const held = yieldApiActionFixture({
            id: "action-held",
            address: owner.address,
            transactions: [
              yieldApiTransactionFixture({
                id: "tx-held",
                network: "solana",
                external: ExternalRequest.cases.Pending.make({
                  id: ExternalRequestId.make("held"),
                }),
              }),
            ],
          });
          let hangs = false;
          let approved = false;
          let inFlight = 0;
          let mostInFlight = 0;
          const { layer } = yield* externalRequestsKit({
            actions: () => [listed, held],
            getActivityAction: () =>
              Effect.suspend(() => {
                inFlight += 1;
                mostInFlight = Math.max(mostInFlight, inFlight);
                return hangs
                  ? Effect.never
                  : Effect.succeed(Option.some(listed));
              }).pipe(
                Effect.ensuring(
                  Effect.sync(() => {
                    inFlight -= 1;
                  })
                )
              ),
            getTransactionStatus: async () => ({
              status: approved ? "approved" : "pending",
            }),
            wallet: solanaWallet,
          });
          yield* Effect.gen(function* () {
            expect(yield* ready).toBe(1);
            hangs = true;
            yield* advance("30 seconds");
            approved = true;
            yield* advance("30 seconds");
            const { progress } = yield* firstReadOf(owner);
            expect(progress.get(heldTransactionId)).toEqual({ approved: true });
            expect(yield* ready).toBe(0);
            expect(mostInFlight).toBe(1);
          }).pipe(Effect.provide(layer));
        })
    );

    it.effect("is not ready while Yield can't tell whether it expired", () =>
      Effect.gen(function* () {
        let reachable = true;
        let listable = true;
        const { layer } = yield* externalRequestsKit({
          actions: () => (listable ? [listed] : null),
          getActivityAction: () =>
            Effect.suspend(() =>
              reachable
                ? Effect.succeed(Option.some(listed))
                : Effect.fail(unreachable("activity-action"))
            ),
          getTransactionStatus: pending,
          wallet: solanaWallet,
        });
        yield* Effect.gen(function* () {
          expect(yield* ready).toBe(1);
          reachable = false;
          yield* advance("30 seconds");
          expect(yield* ready).toBe(0);

          reachable = true;
          yield* advance("30 seconds");
          expect(yield* ready).toBe(1);
          listable = false;
          yield* advance("30 seconds");
          expect(yield* ready).toBe(0);
        }).pipe(Effect.provide(layer));
      })
    );
  });

  it.effect(
    "settles a wait by Yield's receipt while the list can't be read",
    () =>
      Effect.gen(function* () {
        const { layer } = yield* externalRequestsKit({
          actions: () => null,
          getTransactionStatus: pending,
          yieldOperations: {
            getTransactionStatus: () => Effect.succeed(broadcastReceipt),
          },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          const { outcome } = yield* awaitHeld;
          expect(yield* Fiber.join(outcome)).toEqual(broadcastReceipt);
        }).pipe(Effect.scoped, Effect.provide(layer));
      })
  );

  it.effect(
    "settles a wait by Yield's receipt when the host wallet tracks no requests",
    () =>
      Effect.gen(function* () {
        const reads: Array<string> = [];
        let recorded: ActionTransactionReceipt | null = null;
        const { layer, setVisible } = yield* externalRequestsKit({
          actions: () => [],
          getTransactionStatus: null,
          yieldOperations: {
            getTransactionStatus: ({ transactionId }) =>
              Effect.suspend(() => {
                reads.push(transactionId);
                return recorded
                  ? Effect.succeed(recorded)
                  : Effect.fail(unreachable("get-transaction-status"));
              }),
          },
        });
        yield* Effect.gen(function* () {
          const { outcome } = yield* awaitHeld;
          yield* advance("3 seconds");
          yield* advance("3 seconds");
          expect(new Set(reads)).toEqual(new Set(["tx-held"]));
          expect(outcome.pollUnsafe()).toBeUndefined();

          yield* setVisible(false);
          yield* advance("3 seconds");
          const whileHidden = reads.length;
          yield* advance("30 seconds");
          expect(reads).toHaveLength(whileHidden);

          recorded = {
            ...broadcastReceipt,
            external: ExternalRequest.cases.Ended.make({
              id: ExternalRequestId.make("held"),
              outcome: "REJECTED",
            }),
            hash: null,
            status: "FAILED",
          };
          yield* setVisible(true);
          yield* flush;
          expect(yield* Fiber.join(outcome)).toEqual(recorded);
        }).pipe(Effect.scoped, Effect.provide(layer));
      })
  );

  it.effect(
    "wakes every wait when the page shows again, in a wallet that tracks none",
    () =>
      Effect.gen(function* () {
        let recorded = false;
        const { layer, setVisible } = yield* externalRequestsKit({
          actions: () => [],
          getTransactionStatus: null,
          yieldOperations: {
            getTransactionStatus: () =>
              Effect.suspend(() =>
                recorded
                  ? Effect.succeed(broadcastReceipt)
                  : Effect.fail(unreachable("get-transaction-status"))
              ),
          },
        });
        yield* Effect.gen(function* () {
          const waits = [yield* awaitHeld, yield* awaitHeld];
          yield* flush;
          yield* setVisible(false);
          yield* advance("30 seconds");
          recorded = true;
          yield* setVisible(true);
          yield* flush;

          for (const { outcome } of waits)
            expect(yield* Fiber.join(outcome)).toEqual(broadcastReceipt);
        }).pipe(Effect.scoped, Effect.provide(layer));
      })
  );

  it.effect(
    "records the hash a provider answers with after the host passed new ones for the same wallet",
    () =>
      Effect.gen(function* () {
        const asked = yield* Deferred.make<void>();
        const lateAnswer = Promise.withResolvers<SKTransactionStatus>();
        const oldHost = vi
          .fn<HostStatus>()
          .mockResolvedValueOnce({ status: "approved" })
          .mockImplementationOnce(() => {
            Deferred.doneUnsafe(asked, Effect.void);
            return lateAnswer.promise;
          });
        const submitted = vi.fn((_command: unknown) =>
          Effect.succeed(broadcastReceipt)
        );
        const { layer } = yield* externalRequestsKit({
          actions: () => [heldAction("held")],
          getTransactionStatus: oldHost,
          yieldOperations: {
            getTransactionStatus: () => Effect.succeed(broadcastReceipt),
            submitTransactionHashInBackground: submitted,
          },
        });
        yield* Effect.gen(function* () {
          yield* firstRead;
          const { outcome, progress } = yield* awaitHeld;
          yield* Deferred.await(asked);

          for (let render = 0; render < 3; render++)
            yield* readAfter(replaceProvider(async (id) => pending(id)));
          const shown = yield* Queue.clear(progress);
          expect(new Set(shown.map(({ approved }) => approved))).toEqual(
            new Set([true])
          );
          lateAnswer.resolve({ status: "broadcast", txHash: hash });

          expect(yield* Fiber.join(outcome)).toEqual(broadcastReceipt);
          expect(submitted.mock.calls).toEqual([
            [{ transactionId: "tx-held", payload: { hash } }],
          ]);
        }).pipe(Effect.scoped, Effect.provide(layer));
      })
  );

  it.effect("drops a late answer once the host passes another wallet", () =>
    Effect.gen(function* () {
      const lateAnswer = Promise.withResolvers<SKTransactionStatus>();
      const submitted = vi.fn(() => Effect.succeed(broadcastReceipt));
      const { layer } = yield* externalRequestsKit({
        actions: () => [heldAction("held")],
        getTransactionStatus: () => lateAnswer.promise,
        yieldOperations: { submitTransactionHashInBackground: submitted },
      });
      yield* Effect.gen(function* () {
        yield* firstRead;
        yield* replaceProvider(pending, solanaWallet);
        yield* flush;
        expect(yield* currentSnapshot).toBeNull();

        lateAnswer.resolve({ status: "broadcast", txHash: hash });
        yield* flush;
        expect(submitted).not.toHaveBeenCalled();
      }).pipe(Effect.provide(layer));
    })
  );
});
