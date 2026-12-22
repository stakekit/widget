/** What Earn says when a read leaves it without a balance, price or yield. */
import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect } from "effect";
import { Reactivity } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { Locator } from "effect/ui/testing";
import { avalanche, mainnet, polygon } from "viem/chains";

import { resourceInvalidationKeys } from "../../../../src/services/resource-invalidation.ts";
import type { Chain } from "../../../../src/services/wallet/wallet-descriptors.ts";
import {
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { unreachable } from "../../../support/queries.ts";
import {
  connectedWallet,
  mockConnector,
  unsupportedWallet,
  walletShare,
} from "../../../support/wallet.ts";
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

describe.each([
  { shown: "the Compact Layout", arrangement: "stacked", host: {} },
  {
    shown: "the Compact Layout, grouped",
    arrangement: "stacked",
    host: { yieldGrouping: "category" },
  },
  {
    shown: "the Dashboard Layout",
    arrangement: "split",
    host: { layout: "dashboard" },
  },
  {
    shown: "the Dashboard Layout, flat",
    arrangement: "split",
    host: { layout: "dashboard", yieldGrouping: "flat" },
  },
] as const)("An empty catalog in $shown", ({ arrangement, host }) => {
  const placement = { arrangement, host };
  const nothing = (): EarnReads => ({
    ...loaded(),
    catalog: Effect.succeed([]),
  });
  const noYields = Locator.testId("earn-no-yields");
  const loading = Locator.attr("aria-busy", "true");
  const connectedTo = (...connectorChains: Array<Chain>) =>
    walletShare(connectedWallet({ connectorChains }));

  it.effect("is said, with the network picker", () =>
    earnPlay(
      nothing(),
      ({ play, selected }) =>
        Effect.gen(function* () {
          yield* play.expect(noYields).toHaveText(/No yields on this network/);
          yield* play.expect(loading).toBeAbsent();
          yield* play.click(button("Switch network"));
          yield* play.click(Locator.testId(`wallet-chain-${polygon.id}`));
          assert.deepStrictEqual(selected, [polygon.id]);
        }),
      { ...placement, wallet: connectedTo(mainnet, polygon, avalanche) }
    )
  );

  it.effect("names the networks of a wallet that only switches itself", () => {
    const { switchChain: _, ...connector } = mockConnector;
    return earnPlay(
      nothing(),
      ({ play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(noYields)
            .toHaveText(/Switch your wallet to Polygon/);
          yield* play.expect(button("Switch network")).toBeAbsent();
        }),
      {
        ...placement,
        wallet: walletShare({
          ...connectedWallet({ connectorChains: [mainnet, polygon] }),
          connector: connector as typeof mockConnector,
        }),
      }
    );
  });

  it.effect("offers another wallet where this one has no other network", () =>
    earnPlay(
      nothing(),
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(noYields).toHaveText(/No yields on this network/);
          yield* play.expect(button("Switch network")).toBeAbsent();
          yield* play.expect(button("Disconnect")).toExist();
        }),
      { ...placement, wallet: connectedTo(mainnet) }
    )
  );

  it.effect("asks a visitor to connect a wallet", () =>
    earnPlay(
      nothing(),
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(noYields).toHaveText(/No yields available/);
          yield* play.expect(enabledButton("Connect wallet")).toExist();
          yield* play.expect(loading).toBeAbsent();
        }),
      { ...placement, wallet: walletShare() }
    )
  );

  it.effect("leaves an unsupported network to its own way back", () =>
    earnPlay(
      nothing(),
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(noYields).toBeAbsent();
          yield* play
            .expect(Locator.testId("unsupported-network"))
            .toHaveText(/Switch to a supported network/);
        }),
      { ...placement, wallet: walletShare(unsupportedWallet()) }
    )
  );

  it.effect("stays said while the balance is read again", () => {
    const reads = nothing();
    return earnPlay(
      reads,
      ({ play }) =>
        Effect.gen(function* () {
          reads.balances = Effect.never;
          yield* TestClock.adjust("1 minute");
          yield* play.expect(noYields).toExist();
          yield* play.expect(loading).toBeAbsent();
        }),
      placement
    );
  });

  it.effect("loads while the catalog does", () => {
    const reads = nothing();
    return earnPlay(
      reads,
      ({ play }) =>
        Effect.gen(function* () {
          reads.catalog = Effect.never;
          yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
          yield* play.expect(noYields).toBeAbsent();
          yield* play.expect(loading).toExist();
        }),
      placement
    );
  });
});

it.effect("An empty catalog leaves the network to a host's own picker", () =>
  earnPlay(
    { ...loaded(), catalog: Effect.succeed([]) },
    ({ play }) =>
      Effect.gen(function* () {
        yield* play
          .expect(Locator.testId("earn-no-yields"))
          .toHaveText(/Switch to another network/);
        yield* play.expect(button("Switch network")).toBeAbsent();
      }),
    {
      host: { variant: "zerion" },
      wallet: walletShare(
        connectedWallet({ connectorChains: [mainnet, polygon] })
      ),
    }
  )
);
