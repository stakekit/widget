import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Reactivity } from "effect/reactivity";
import { mainnet } from "viem/chains";

import type { YieldAction } from "../../src/domain/earn/action-models.ts";
import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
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
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../fixtures/index.ts";
import { makeConnectedWalletState } from "../fixtures/wallet-state.ts";
import {
  advance,
  flush,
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
        externalId,
        externalStatus: "PENDING",
      }),
    ],
  });

const observer = Effect.fnUntraced(function* (
  getTransactionStatus: NonNullable<SKWallet["getTransactionStatus"]>,
  actions: () => ReadonlyArray<YieldAction>
) {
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
            Effect.sync(() => {
              const items = actions();
              return { items, total: items.length, offset: 0, limit: 50 };
            }),
        }),
        config,
        queryCacheLayer.pipe(Layer.provide(Reactivity.layer)),
      ])
    ),
    events: kit.events.publishedEvents,
  };
});

describe("Pending External Transaction Requests", () => {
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
          const snapshot = yield* PendingExternalRequests.get({
            owner: walletScopeOwnerArgs(scope),
          });
          expect(snapshot.actions.map((action) => action.id)).toEqual([
            "action-missing",
            "action-available",
          ]);
          expect([...snapshot.progress.keys()]).toEqual(["tx-available"]);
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
              externalId: "host-1",
              externalStatus: "BROADCASTED",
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
