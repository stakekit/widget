import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import { EarnPosition } from "../../../src/domain/earn/balance.ts";
import type { YieldBalancesCommand } from "../../../src/domain/finance/models.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { walletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import { YieldPositions } from "../../../src/queries/yield-positions/yield-positions.ts";
import type { YieldResourceSource } from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../fixtures/index.ts";
import {
  advance,
  flush,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

type GetPositions = YieldResourceSource["Service"]["getPositions"];

const address = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const scope = new WalletScopeKey({ address, network: "ethereum" });
const args = walletScopeOwnerArgs(scope);

const yieldModel = yieldApiYieldFixture();
const position = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({
      amount: "2",
      amountUsd: "2",
      token: yieldModel.token,
      type: "active",
    }),
  ],
  outputTokenBalance: null,
  yieldId: yieldModel.id,
});

const read = (
  items: ReadonlyArray<EarnPosition>,
  uncheckedYieldIds: ReadonlyArray<YieldId> = []
) => Effect.succeed({ items, uncheckedYieldIds });

const answering = () =>
  vi.fn<GetPositions>((_command: YieldBalancesCommand) => read([position]));

const providePositions = (getPositions: GetPositions) =>
  Effect.provide(
    queryTestLayer(
      YieldPositions.layer.pipe(
        Layer.provide(yieldResourceSourceLayer({ getPositions }))
      )
    )
  );

describe("YieldPositions", () => {
  it.effect(
    "shares one read across additional addresses and EVM address casing, and reads another owner on its own",
    () => {
      const checksummed = Schema.decodeSync(WalletAddress)(
        "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"
      );
      const getPositions = answering();
      return Effect.gen(function* () {
        yield* YieldPositions.get(
          walletScopeOwnerArgs(
            new WalletScopeKey({ address: checksummed, network: "ethereum" })
          )
        );
        yield* YieldPositions.get(
          walletScopeOwnerArgs(
            new WalletScopeKey({
              additionalAddresses: { binanceBeaconAddress: "bnb-address" },
              address: WalletAddress.make(checksummed.toLowerCase()),
              network: "ethereum",
            })
          )
        );
        yield* YieldPositions.get(
          walletScopeOwnerArgs(new WalletScopeKey({ address, network: "base" }))
        );

        expect(
          getPositions.mock.calls.map(([command]) => command.queries)
        ).toEqual([
          [{ address: checksummed.toLowerCase(), network: "ethereum" }],
          [{ address, network: "base" }],
        ]);
      }).pipe(providePositions(getPositions));
    }
  );

  it.effect("fails with the request's error and recovers on retry", () => {
    let offline = true;
    const requestError = unreachable("yield-positions");
    return Effect.gen(function* () {
      const positions = yield* watch(YieldPositions.changes(args));
      expect(Option.getOrThrow(AsyncResult.error(positions.latest()))).toBe(
        requestError
      );

      offline = false;
      yield* YieldPositions.invalidate(args);
      yield* flush;
      expect(AsyncResult.getOrThrow(positions.latest()).items).toEqual([
        position,
      ]);
    }).pipe(
      providePositions(() =>
        offline ? Effect.fail(requestError) : read([position])
      )
    );
  });

  it.effect(
    "reads again when the owner's positions are invalidated, and not for another owner",
    () => {
      const getPositions = answering();
      return Effect.gen(function* () {
        yield* watch(YieldPositions.changes(args));

        yield* Reactivity.invalidate(
          resourceInvalidationKeys.yieldPositions(scope)
        );
        yield* flush;
        expect(getPositions).toHaveBeenCalledTimes(2);

        yield* Reactivity.invalidate(
          resourceInvalidationKeys.yieldPositions(
            new WalletScopeKey({ address, network: "base" })
          )
        );
        yield* flush;
        expect(getPositions).toHaveBeenCalledTimes(2);
      }).pipe(providePositions(getPositions));
    }
  );

  it.effect("reads every minute while watched and stops once unwatched", () => {
    const getPositions = answering();
    return Effect.gen(function* () {
      const positions = yield* watch(YieldPositions.changes(args));
      expect(getPositions).toHaveBeenCalledTimes(1);

      yield* advance("1 minute");
      expect(getPositions).toHaveBeenCalledTimes(2);

      yield* positions.stop;
      yield* advance("2 minutes");
      expect(getPositions).toHaveBeenCalledTimes(2);
    }).pipe(providePositions(getPositions));
  });

  it.effect(
    "skips scheduled reads while the page is hidden and reads once when it is shown",
    () => {
      const getPositions = answering();
      return Effect.gen(function* () {
        yield* watch(YieldPositions.changes(args));

        yield* TestQuery.setVisible(false);
        yield* advance("3 minutes");
        expect(getPositions).toHaveBeenCalledTimes(1);

        yield* TestQuery.setVisible(true);
        yield* flush;
        expect(getPositions).toHaveBeenCalledTimes(2);

        yield* advance("1 minute");
        expect(getPositions).toHaveBeenCalledTimes(3);
      }).pipe(providePositions(getPositions));
    }
  );

  describe("a yield the API couldn't check", () => {
    const unseen = YieldId.make("ethereum-compound-usdc");

    /** Reads `answers` in turn as the owner's positions refresh. */
    const reading = (
      ...answers: ReadonlyArray<ReturnType<GetPositions>>
    ): GetPositions => {
      let next = 0;
      return () => answers[next++] ?? Effect.die("no answer left");
    };

    it.effect("keeps the position it last read, apart from the current", () =>
      Effect.gen(function* () {
        const positions = yield* watch(YieldPositions.changes(args));
        yield* advance("1 minute");

        expect(AsyncResult.getOrThrow(positions.latest())).toEqual({
          items: [],
          kept: [position],
          uncheckedYieldIds: [position.yieldId, unseen],
        });
        // It is still the last one read when the next check fails too.
        yield* advance("1 minute");
        expect(AsyncResult.getOrThrow(positions.latest()).kept).toEqual([
          position,
        ]);
      }).pipe(
        providePositions(
          reading(
            read([position]),
            read([], [position.yieldId, unseen]),
            read([], [position.yieldId])
          )
        )
      )
    );

    it.effect("forgets it once a read succeeds without the position", () =>
      Effect.gen(function* () {
        const positions = yield* watch(YieldPositions.changes(args));
        yield* advance("1 minute");
        expect(AsyncResult.getOrThrow(positions.latest()).kept).toEqual([]);

        yield* advance("1 minute");
        expect(AsyncResult.getOrThrow(positions.latest()).kept).toEqual([]);
      }).pipe(
        providePositions(
          reading(read([position]), read([]), read([], [position.yieldId]))
        )
      )
    );

    it.effect("keeps nothing of another owner's", () =>
      Effect.gen(function* () {
        yield* YieldPositions.get(args);
        const other = yield* YieldPositions.get({ ...args, network: "base" });

        expect(other.kept).toEqual([]);
      }).pipe(
        providePositions(
          reading(read([position]), read([], [position.yieldId]))
        )
      )
    );

    it.effect("still has it after the cache let the entry go", () =>
      Effect.gen(function* () {
        const positions = yield* watch(YieldPositions.changes(args));
        yield* positions.stop;
        yield* advance("10 minutes");

        const again = yield* YieldPositions.get(args);
        expect(again.kept).toEqual([position]);
      }).pipe(
        providePositions(
          reading(read([position]), read([], [position.yieldId]))
        )
      )
    );
  });
});
