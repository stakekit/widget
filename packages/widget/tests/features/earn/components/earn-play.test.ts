/** What Earn says when a read leaves it without a balance, price or yield. */
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Locator } from "effect/ui/testing";

import { yieldApiYieldFixture } from "../../../fixtures/index.ts";
import {
  amountInput,
  amountSection,
  earnPlay,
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
