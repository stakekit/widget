import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import type { ActivityActionsPage } from "../../../src/domain/activity/models.ts";
import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeOwnerKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { InFlightCancels } from "../../../src/queries/in-flight-cancels/in-flight-cancels.ts";
import type { YieldResourceSource } from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import { yieldApiActionFixture } from "../../fixtures/index.ts";
import {
  advance,
  flush,
  queryTestLayer,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

type ListActivity = YieldResourceSource["Service"]["listActivity"];

const owner = {
  address: WalletAddress.make("0x00000000000000000000000000000000000000a1"),
  network: "ethereum-sepolia" as const,
};
const yieldId = YieldId.make("ethereum-sepolia-usdc-zama-confidential-vault");
const args = { owner, yieldId };

const firstHandle = `0x${"a1".repeat(32)}`;
const secondHandle = `0x${"b2".repeat(32)}`;

const cancel = (
  encryptedAmount: string | undefined,
  status: "PROCESSING" | "SUCCESS" = "PROCESSING"
): YieldAction =>
  yieldApiActionFixture({
    ...(encryptedAmount === undefined ? {} : { encryptedAmount }),
    status,
    type: "CANCEL_PENDING",
    yieldId,
  });

const page = (items: ReadonlyArray<YieldAction>): ActivityActionsPage => ({
  items: [...items],
  limit: 20,
  offset: 0,
  total: items.length,
});

const provideCancels = (listActivity: ListActivity) =>
  Effect.provide(
    queryTestLayer(
      InFlightCancels.layer.pipe(
        Layer.provide(yieldResourceSourceLayer({ listActivity }))
      )
    )
  );

describe("InFlightCancels", () => {
  it.effect(
    "looks up the Yield's first 20 processing cancels and reports their encrypted amounts",
    () => {
      const listActivity = vi.fn<ListActivity>(() =>
        Effect.succeed(
          page([
            cancel(firstHandle.toUpperCase().replace("0X", "0x")),
            cancel(undefined),
            cancel(secondHandle, "SUCCESS"),
          ])
        )
      );
      return Effect.gen(function* () {
        const handles = yield* InFlightCancels.get(args);

        expect(listActivity).toHaveBeenCalledExactlyOnceWith({
          address: owner.address,
          limit: 20,
          offset: 0,
          statuses: ["PROCESSING"],
          type: "CANCEL_PENDING",
          yieldId,
        });
        expect([...handles]).toEqual([firstHandle]);
      }).pipe(provideCancels(listActivity));
    }
  );

  it.effect(
    "reads again when the owner's positions are invalidated, dropping a confirmed cancel",
    () => {
      const responses = [
        page([cancel(firstHandle), cancel(secondHandle)]),
        page([cancel(secondHandle)]),
      ];
      let reads = 0;
      const listActivity = vi.fn<ListActivity>(() =>
        Effect.succeed(responses[reads++]!)
      );
      return Effect.gen(function* () {
        const cancels = yield* watch(InFlightCancels.changes(args));
        expect([...AsyncResult.getOrThrow(cancels.latest())]).toEqual([
          firstHandle,
          secondHandle,
        ]);

        yield* Reactivity.invalidate(
          resourceInvalidationKeys.yieldPositions(
            new WalletScopeOwnerKey({
              address: WalletAddress.make(
                "0x00000000000000000000000000000000000000b2"
              ),
              network: "ethereum-sepolia",
            })
          )
        );
        yield* flush;
        expect(listActivity).toHaveBeenCalledTimes(1);

        yield* Reactivity.invalidate(
          resourceInvalidationKeys.yieldPositions(
            new WalletScopeOwnerKey(owner)
          )
        );
        yield* flush;
        expect(listActivity).toHaveBeenCalledTimes(2);
        expect([...AsyncResult.getOrThrow(cancels.latest())]).toEqual([
          secondHandle,
        ]);
      }).pipe(provideCancels(listActivity));
    }
  );

  it.effect(
    "looks up every minute while shown, skips while hidden and looks up once when shown",
    () => {
      const listActivity = vi.fn<ListActivity>(() => Effect.succeed(page([])));
      return Effect.gen(function* () {
        yield* watch(InFlightCancels.changes(args));
        yield* advance("1 minute");
        expect(listActivity).toHaveBeenCalledTimes(2);

        yield* TestQuery.setVisible(false);
        yield* advance("3 minutes");
        expect(listActivity).toHaveBeenCalledTimes(2);

        yield* TestQuery.setVisible(true);
        yield* flush;
        expect(listActivity).toHaveBeenCalledTimes(3);
      }).pipe(provideCancels(listActivity));
    }
  );
});
