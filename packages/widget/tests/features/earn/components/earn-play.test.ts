/** What Earn says when a read leaves it without a balance, price or yield. */
import { describe, it } from "@effect/vitest";
import { Deferred, Effect } from "effect";
import { Reactivity } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { Locator } from "effect/ui/testing";

import { resourceInvalidationKeys } from "../../../../src/services/resource-invalidation.ts";
import {
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { unreachable } from "../../../support/queries.ts";
import { walletShare } from "../../../support/wallet.ts";
import {
  amountInput,
  amountSection,
  button,
  earnPlay,
  enabledButton,
  type EarnReads,
} from "./earn-harness.ts";

const stake = yieldApiYieldFixture({
  rewardRate: { components: [], rateType: "APY", total: 0.05 },
});

/** Ten ETH to stake, at $2,000 each. */
const loaded = (): EarnReads => ({
  catalog: Effect.succeed([stake]),
  balances: Effect.succeed([{ token: stake.token, amount: "10" }]),
  prices: { ETH: 2000 },
});

describe("The value of an amount", () => {
  it.effect("shows beside it", () =>
    earnPlay(loaded(), ({ play }) =>
      Effect.gen(function* () {
        yield* play.expect(amountSection).toHaveText(/\$0\.00/);
        yield* play.type(amountInput, "1.5");
        yield* play.expect(amountSection).toHaveText(/\$3,000\.00/);
      })
    )
  );

  it.effect("stays out for a token without a price", () =>
    earnPlay({ ...loaded(), prices: { ETH: 0 } }, ({ play }) =>
      Effect.gen(function* () {
        const usd = Locator.text("$");
        yield* play.expect(usd).toBeAbsent();
        yield* play.type(amountInput, "1.5");
        yield* play.expect(usd).toBeAbsent();
      })
    )
  );
});

describe("A wallet balance that can't be read", () => {
  const unread = button("Couldn't load your balance");
  const retry = button("Try again");
  const failing = (): EarnReads => ({
    ...loaded(),
    balances: Effect.fail(unreachable("token-balances-scan")),
  });

  it.effect("is said on the button, with Retry beside it", () => {
    const reads = failing();
    return earnPlay(reads, ({ play }) =>
      Effect.gen(function* () {
        yield* play.expect(unread).toBeDisabled();
        yield* play.type(amountInput, "1.5");
        yield* play.expect(unread).toBeDisabled();

        reads.balances = Effect.never;
        yield* play.click(retry);
        // It says nothing is wrong while it reads again.
        yield* play.expect(unread).toBeAbsent();
        yield* play.expect(retry).toBeAbsent();
      })
    );
  });

  it.effect("goes on with the amount typed once Retry reads it", () => {
    const reads = failing();
    return earnPlay(reads, ({ play }) =>
      Effect.gen(function* () {
        yield* play.type(amountInput, "1.5");
        reads.balances = loaded().balances;
        yield* play.click(retry);
        yield* play.expect(amountSection).toHaveText(/10 ETH available/);
        yield* play.expect(enabledButton("Stake")).toExist();
        yield* play.expect(retry).toBeAbsent();
      })
    );
  });

  it.effect("limits an amount by the yield alone", () => {
    const { mechanics } = yieldApiYieldDtoFixture();
    const capped = yieldApiYieldFixture({
      mechanics: {
        ...mechanics,
        arguments: {
          enter: {
            fields: [
              {
                name: "amount",
                type: "string",
                label: "Amount",
                required: true,
                maximum: "1000",
              },
            ],
          },
          exit: { fields: [] },
        },
      },
    });
    return earnPlay(
      { ...failing(), catalog: Effect.succeed([capped]) },
      ({ play }) => play.expect(amountSection).toHaveText(/Max 1,000 ETH/)
    );
  });

  it.effect("doesn't stop a visitor without a wallet", () =>
    earnPlay(
      failing(),
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(enabledButton("Connect wallet")).toExist();
          yield* play.expect(unread).toBeAbsent();
          yield* play.expect(retry).toBeAbsent();
        }),
      { wallet: walletShare() }
    )
  );
});

describe("A background refresh", () => {
  it.effect(
    "leaves the button as it is while the balance is read again",
    () => {
      const reads = loaded();
      return earnPlay(reads, ({ play }) =>
        Effect.gen(function* () {
          yield* play.type(amountInput, "1.5");
          yield* play.expect(enabledButton("Stake")).toExist();

          const scanning = yield* Deferred.make<void>();
          reads.balances = Deferred.succeed(scanning, undefined).pipe(
            Effect.andThen(Effect.never)
          );
          yield* TestClock.adjust("1 minute");
          yield* Deferred.await(scanning);
          yield* play.expect(enabledButton("Stake")).toExist();
        })
      );
    }
  );

  it.effect(
    "leaves the button as it is while the catalog is read again",
    () => {
      const reads = loaded();
      return earnPlay(reads, ({ play }) =>
        Effect.gen(function* () {
          yield* play.type(amountInput, "1.5");
          reads.catalog = Effect.never;
          yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
          yield* play.expect(enabledButton("Stake")).toExist();
        })
      );
    }
  );

  it.effect("keeps the last balance when it can't be read again", () => {
    const reads = loaded();
    return earnPlay(reads, ({ play }) =>
      Effect.gen(function* () {
        yield* play.type(amountInput, "1.5");
        reads.balances = Effect.fail(unreachable("token-balances-scan"));
        yield* TestClock.adjust("1 minute");
        yield* play.expect(amountSection).toHaveText(/10 ETH available/);
        yield* play.expect(enabledButton("Stake")).toExist();
      })
    );
  });
});
