import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { YieldId } from "../../../src/domain/identity/identifiers.ts";
import {
  withClosedYields,
  withOfferedTokens,
} from "../../../src/services/api/internal/enterable-yields.ts";
import type {
  LegacyResourceSource,
  YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import { yieldApiYieldFixture } from "../../fixtures/index.ts";

const open = YieldId.make("open");
const unlisted = YieldId.make("unlisted");
const closedByApi = YieldId.make("closed-by-api");

const yieldWith = (id: YieldId, enter = true) => ({
  ...yieldApiYieldFixture({ id }),
  status: { enter, exit: true },
});
const yields = [
  yieldWith(open),
  yieldWith(unlisted),
  yieldWith(closedByApi, false),
];

const yieldSource = {
  getOpportunity: (yieldId: YieldId) =>
    Effect.succeed(yields.find(({ id }) => id === yieldId)!),
  listYields: () =>
    Effect.succeed({ items: yields, limit: 20, offset: 0, total: 3 }),
} as unknown as YieldResourceSource["Service"];

const tokenSource = {
  getTokenOptions: () =>
    Effect.succeed([
      { token: { symbol: "A" }, availableYields: [open, unlisted] },
      { token: { symbol: "B" }, availableYields: [unlisted] },
    ]),
} as unknown as LegacyResourceSource["Service"];

const directory = {} as Parameters<
  YieldResourceSource["Service"]["listYields"]
>[0];
const catalogue = {} as Parameters<
  LegacyResourceSource["Service"]["getTokenOptions"]
>[0];

describe("the yields a host lets the user enter", () => {
  it.effect("closes every other yield to entering, never to exiting", () =>
    Effect.gen(function* () {
      const source = withClosedYields(
        yieldSource,
        Effect.succeed(new Set([open, closedByApi]))
      );

      const page = yield* source.listYields(directory);
      expect(page.items?.map(({ id, status }) => [id, status])).toEqual([
        [open, { enter: true, exit: true }],
        [unlisted, { enter: false, exit: true }],
        // The host's list opens nothing the API closed.
        [closedByApi, { enter: false, exit: true }],
      ]);
      expect((yield* source.getOpportunity(unlisted)).status).toEqual({
        enter: false,
        exit: true,
      });
    })
  );

  it.effect("leaves out the tokens with only closed yields", () =>
    Effect.gen(function* () {
      const offered = (enterable: ReadonlyArray<YieldId>) =>
        withOfferedTokens(
          tokenSource,
          Effect.succeed(new Set(enterable))
        ).getTokenOptions(catalogue);

      expect(yield* offered([open])).toEqual([
        { token: { symbol: "A" }, availableYields: [open] },
      ]);
      expect(yield* offered([])).toEqual([]);
    })
  );

  it.effect("changes nothing without a list", () =>
    Effect.gen(function* () {
      const all = Effect.succeed(undefined);

      expect(
        (yield* withClosedYields(yieldSource, all).listYields(directory)).items
      ).toEqual(yields);
      expect(
        yield* withOfferedTokens(tokenSource, all).getTokenOptions(catalogue)
      ).toHaveLength(2);
    })
  );
});
