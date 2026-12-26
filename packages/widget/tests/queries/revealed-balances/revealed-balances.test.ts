import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  ConfidentialHandle,
  type EarnBalance,
  EarnPosition,
} from "../../../src/domain/earn/balance.ts";
import { exactDecimal } from "../../../src/domain/finance/exact.ts";
import { Prices } from "../../../src/domain/finance/prices.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { walletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import {
  RevealedHandles,
  revealedValuations,
  revealedYieldIds,
  withRevealedBalances,
} from "../../../src/queries/revealed-balances/revealed-balances.ts";
import { SingleYieldBalances } from "../../../src/queries/single-yield-balances/single-yield-balances.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../src/queries/token-prices/token-prices.ts";
import { YieldOpportunity } from "../../../src/queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../src/queries/yield-positions/yield-positions.ts";
import { LegacyResourceSource } from "../../../src/services/api/resource-sources.ts";
import { RevealedBalances } from "../../../src/services/zama/revealed-balances.ts";
import {
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../fixtures/index.ts";
import {
  flush,
  legacyResourceSourceLayer,
  queryTestLayer,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

/** A Yield in ETH (18 decimals) priced at 4 USD. */
const revealedYield = yieldApiYieldFixture();

const encryptedHandle = Schema.decodeSync(ConfidentialHandle)(
  `0x${"c3".repeat(32)}`
);

/** A position whose one balance hides its shares behind `encryptedHandle`. */
const encryptedPosition = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({
      amount: "0",
      amountRaw: "0",
      amountUsd: "0",
      isEncrypted: true,
      shareAmountRaw: encryptedHandle,
      token: revealedYield.token,
    }),
  ],
  outputTokenBalance: null,
  yieldId: revealedYield.id,
});

/** A balance's shown amounts, decimals as strings. */
const balanceView = (balance: EarnBalance | undefined) => ({
  amount: balance?.amount.toFixed(),
  amountRaw: balance?.amountRaw,
  amountUsd: balance?.amountUsd?.toFixed(),
  isEncrypted: balance?.isEncrypted,
  shares:
    balance?.shares?._tag === "Revealed"
      ? { ...balance.shares, amount: balance.shares.amount.toFixed() }
      : balance?.shares,
});

const encryptedBalanceView = {
  amount: "0",
  amountRaw: 0n,
  amountUsd: "0",
  isEncrypted: true,
  shares: { _tag: "Encrypted", handle: encryptedHandle },
};

/** `encryptedPosition`'s balance once revealed: 2.5 ETH at 4 USD. */
const revealedBalanceView = {
  amount: "2.5",
  amountRaw: 2_500_000_000_000_000_000n,
  amountUsd: "10",
  isEncrypted: undefined,
  shares: {
    _tag: "Revealed",
    amount: "2.5",
    amountRaw: 2_500_000_000_000_000_000n,
    handle: encryptedHandle,
  },
};

const owner = walletScopeOwnerArgs(
  new WalletScopeKey({
    address: WalletAddress.make("0x00000000000000000000000000000000000000a1"),
    network: "ethereum",
  })
);

/**
 * The queries a component reads to show revealed balances, over sources
 * that serve the encrypted position, the revealed Yield and its 4 USD price.
 */
const revealing = () => {
  const getPositions = vi.fn(() =>
    Effect.succeed({ items: [encryptedPosition], uncheckedYieldIds: [] })
  );
  const getSingleYieldBalances = vi.fn(() => Effect.succeed(encryptedPosition));
  const getOpportunity = vi.fn(() => Effect.succeed(revealedYield));
  const getPrices = vi.fn<LegacyResourceSource["Service"]["getPrices"]>(() =>
    Effect.succeed(
      new Prices(
        new Map([
          [
            `${revealedYield.token.network}-`,
            { price: exactDecimal(4), price24H: undefined },
          ],
        ])
      )
    )
  );
  const layer = queryTestLayer(
    Layer.mergeAll(
      RevealedHandles.layer,
      SingleYieldBalances.layer,
      TokenPrices.layer,
      YieldOpportunity.layer,
      YieldPositions.layer
    ).pipe(
      Layer.provideMerge(RevealedBalances.layer),
      Layer.provide([
        yieldResourceSourceLayer({
          getOpportunity,
          getPositions,
          getSingleYieldBalances,
        }),
        legacyResourceSourceLayer({ getPrices }),
      ])
    )
  );
  return { getOpportunity, getPositions, getPrices, layer };
};

/** How a component values the revealed Yields: their Yield and one price read. */
const valuationsOf = (
  positions: ReadonlyArray<EarnPosition>,
  handles: ReadonlyMap<ConfidentialHandle, bigint>
) =>
  Effect.gen(function* () {
    const yields = yield* Effect.forEach(
      revealedYieldIds(positions, handles),
      (yieldId) => YieldOpportunity.get({ yieldId })
    );
    const prices =
      yields.length === 0
        ? null
        : yield* TokenPrices.get(
            tokenPricesArgs({
              currency: "USD",
              tokenList: yields.map(({ token }) => token),
            })
          );
    return revealedValuations(yields, prices);
  });

const reveal = RevealedBalances.use((revealed) =>
  revealed.addHandles([[encryptedHandle, 2_500_000_000_000_000_000n]])
).pipe(Effect.andThen(flush));

describe("RevealedHandles", () => {
  it.effect("publishes the revealed handles now and after each reveal", () => {
    const { layer } = revealing();
    return Effect.gen(function* () {
      const handles = yield* watch(RevealedHandles.changes({}));
      expect(AsyncResult.getOrThrow(handles.latest())).toEqual(new Map());

      yield* RevealedBalances.use((revealed) =>
        revealed.addHandles([[encryptedHandle, 7n]])
      );
      yield* flush;

      expect(AsyncResult.getOrThrow(handles.latest())).toEqual(
        new Map([[encryptedHandle, 7n]])
      );
    }).pipe(Effect.provide(layer));
  });
});

describe("withRevealedBalances", () => {
  it.effect(
    "replaces a revealed encrypted balance in positions until its handle is forgotten",
    () => {
      const { getOpportunity, getPositions, getPrices, layer } = revealing();
      return Effect.gen(function* () {
        const positions = yield* watch(YieldPositions.changes(owner));
        const handles = yield* watch(RevealedHandles.changes({}));
        const balance = Effect.gen(function* () {
          const items = AsyncResult.getOrThrow(positions.latest()).items;
          const revealed = AsyncResult.getOrThrow(handles.latest());
          const valuations = yield* valuationsOf(items, revealed);
          return balanceView(
            withRevealedBalances(items, revealed, valuations)[0]?.balances[0]
          );
        });

        expect(yield* balance).toEqual(encryptedBalanceView);
        // Only a revealed Yield is valued.
        expect(getOpportunity).not.toHaveBeenCalled();
        expect(getPrices).not.toHaveBeenCalled();

        yield* reveal;
        expect(yield* balance).toEqual(revealedBalanceView);
        // Revealing reads no positions again.
        expect(getPositions).toHaveBeenCalledOnce();

        yield* RevealedBalances.use((revealed) => revealed.forgetHandles);
        yield* flush;
        expect(yield* balance).toEqual(encryptedBalanceView);
      }).pipe(Effect.provide(layer));
    }
  );

  it.effect(
    "shows a single Yield's revealed balance in place of the encrypted one",
    () => {
      const { layer } = revealing();
      return Effect.gen(function* () {
        const position = yield* SingleYieldBalances.get({
          owner,
          yieldId: revealedYield.id,
        });
        yield* reveal;
        const handles = yield* RevealedHandles.get({});

        const [revealed] = withRevealedBalances(
          [position],
          handles,
          yield* valuationsOf([position], handles)
        );

        expect(balanceView(revealed?.balances[0])).toEqual(revealedBalanceView);
      }).pipe(Effect.provide(layer));
    }
  );
});
