/**
 * Balances the user revealed this session, shown in place of their
 * encrypted ones. Revealing reads no positions again: a component watches
 * `RevealedHandles` beside its positions and overlays them with
 * `withRevealedBalances`, valuing only the Yields `revealedYieldIds` names
 * (their `YieldOpportunity` and one `TokenPrices` read).
 */
import { Effect, Schema, Stream, Predicate } from "effect";
import { Query } from "effect/ui";

import {
  ConfidentialHandle,
  type EarnBalance,
} from "../../domain/earn/balance.ts";
import {
  ConfidentialTokenBalanceKeySchema,
  type ConfidentialValuation,
  type RevealedBalances as RevealedBalancesValues,
  fillConfidentialPosition,
  hasRevealedBalance,
} from "../../domain/earn/confidential-balance.ts";
import type { EarnYieldWithProvider } from "../../domain/earn/yield-schema.ts";
import type { Prices } from "../../domain/finance/prices.ts";
import type { YieldId } from "../../domain/identity/identifiers.ts";
import { RevealedBalances } from "../../services/zama/revealed-balances.ts";
import { held } from "../../shared/effect/held-schema.ts";

const Handles = Schema.ReadonlyMap(
  Schema.toType(ConfidentialHandle),
  Schema.BigInt
);
type Handles = typeof Handles.Type;

/**
 * The cleartext of each encrypted balance the user revealed, now and after
 * each reveal or forget. Device state, so never server-rendered.
 */
export class RevealedHandles extends Query.StreamService<RevealedHandles>()(
  "@stakekit/widget/queries/RevealedHandles",
  { success: Handles, server: false }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const revealed = yield* RevealedBalances;
      return () => revealed.changes.pipe(Stream.map(({ handles }) => handles));
    })
  );
}

/**
 * The balances the user revealed this session, token balances included, now
 * and after each reveal or forget: what a confidential entry token's
 * balance reads from. Device state, so never server-rendered.
 */
export class RevealedValues extends Query.StreamService<RevealedValues>()(
  "@stakekit/widget/queries/RevealedValues",
  {
    success: held(
      "RevealedBalances",
      (value: unknown): value is RevealedBalancesValues =>
        Predicate.isObjectOrArray(value) && "tokenBalances" in value,
      Schema.Struct({
        handles: Handles,
        tokenBalances: Schema.HashMap(
          ConfidentialTokenBalanceKeySchema,
          Schema.BigInt
        ),
      })
    ),
    server: false,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const revealed = yield* RevealedBalances;
      return () => revealed.changes;
    })
  );
}

type Position = Readonly<{
  readonly balances: ReadonlyArray<EarnBalance>;
  readonly yieldId: YieldId;
}>;

/** The Yields whose revealed balances need valuing, each once. */
export const revealedYieldIds = (
  positions: ReadonlyArray<Position>,
  handles: Handles
): ReadonlyArray<YieldId> => [
  ...new Set(
    positions
      .filter((position) => hasRevealedBalance(position, handles))
      .map((position) => position.yieldId)
  ),
];

/** How each revealed Yield is valued: its token's USD price, when known. */
export const revealedValuations = (
  yields: ReadonlyArray<EarnYieldWithProvider>,
  prices: Prices | null
): ReadonlyMap<YieldId, ConfidentialValuation> =>
  new Map(
    yields.map((yieldDto) => [
      yieldDto.id,
      { yieldDto, usdPrice: prices?.getByToken(yieldDto.token)?.price ?? null },
    ])
  );

/**
 * Positions with each revealed balance in place of its encrypted one,
 * valued where `valuations` holds its Yield; the positions as they are when
 * nothing is revealed.
 */
export const withRevealedBalances = <P extends Position>(
  positions: ReadonlyArray<P>,
  handles: Handles,
  valuations: ReadonlyMap<YieldId, ConfidentialValuation>
): ReadonlyArray<P> =>
  positions.some((position) => hasRevealedBalance(position, handles))
    ? positions.map((position) =>
        fillConfidentialPosition(
          position,
          handles,
          valuations.get(position.yieldId) ?? null
        )
      )
    : positions;
