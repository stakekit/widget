/** What Earn says when a read leaves it without a balance, price or yield. */
import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect } from "effect";
import { Reactivity } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { avalanche, mainnet, polygon } from "viem/chains";

import type { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { resourceInvalidationKeys } from "../../../../src/services/resource-invalidation.ts";
import type { Chain } from "../../../../src/services/wallet/wallet-descriptors.ts";
import {
  confidentialYieldFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { positionIn } from "../../../support/earn-reads.ts";
import { unreachable } from "../../../support/queries.ts";
import { decodeValidator } from "../../../support/validators.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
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
  type EarnPlay,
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

/** A yield whose enter amount always takes the whole balance. */
const wholeBalance = () => {
  const { mechanics } = yieldApiYieldDtoFixture();
  return yieldApiYieldFixture({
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
              minimum: "-1",
              maximum: "-1",
            },
          ],
        },
        exit: { fields: [] },
      },
    },
  });
};

describe("The amount of a yield that takes the whole balance", () => {
  it.effect("shows the balance and can't be changed", () =>
    earnPlay(
      { ...loaded(), catalog: Effect.succeed([wholeBalance()]) },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(amountInput).toHaveValue("10");
          yield* play.expect(amountInput).toBeDisabled();
          yield* play
            .expect(Locator.inside(amountSection, button("Max")))
            .toBeAbsent();
          yield* play.expect(enabledButton("Stake")).toExist();
        })
    )
  );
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
        const usd = Locator.text("$", { exact: false });
        yield* play.expect(usd).toBeAbsent();
        yield* play.type(amountInput, "1.5");
        yield* play.expect(usd).toBeAbsent();
      })
    )
  );
});

describe("The balance an amount would add to", () => {
  const estimate = Locator.text("Est. active balance");
  const held = [positionIn(stake.id, stake.token, "50")];

  it.effect("shows with the amount added", () =>
    earnPlay({ ...loaded(), positions: walletPositions(held) }, ({ play }) =>
      Effect.gen(function* () {
        yield* play.type(amountInput, "1");
        yield* play.expect(estimate).toExist();
        yield* play.expect(Locator.text("50 → 51 ETH")).toExist();
      })
    )
  );

  it.effect.each([
    { name: "held before", unchecked: { kept: held } },
    { name: "never seen", unchecked: { unseen: [stake.id] } },
  ])("stays out for a yield the API couldn't check, $name", ({ unchecked }) =>
    earnPlay(
      { ...loaded(), positions: walletPositions([], unchecked) },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.type(amountInput, "1");
          yield* play.expect(amountSection).toHaveText(/\$2,000\.00/);
          yield* play.expect(estimate).toBeAbsent();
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

  it.effect("states the maximum in full, on the panel and in the error", () => {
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
                maximum: "1234567.123456",
              },
            ],
          },
          exit: { fields: [] },
        },
      },
    });
    return earnPlay(
      { ...failing(), catalog: Effect.succeed([capped]) },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(amountSection)
            .toHaveText(/Max 1,234,567\.123456 ETH/);
          yield* play.type(amountInput, "1234568");
          yield* play
            .expect(amountSection)
            .toHaveText(/Enter at most 1,234,567\.123456 ETH/);
        })
    );
  });

  it.effect("states no amount or value for a yield that takes all of it", () =>
    earnPlay(
      { ...failing(), catalog: Effect.succeed([wholeBalance()]) },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(amountInput).toHaveValue("");
          yield* play.expect(amountSection).toHaveText(/^[^$]*$/);
        })
    )
  );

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

it.effect(
  "An empty catalog offers another wallet beside a host's picker with nowhere to go",
  () =>
    earnPlay(
      { ...loaded(), catalog: Effect.succeed([]) },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(Locator.testId("earn-no-yields"))
            .toHaveText(/Connect a different wallet/);
          yield* play.expect(button("Disconnect")).toExist();
        }),
      { host: { variant: "zerion" } }
    )
);

describe("A validator search under a Validator Policy", () => {
  const validator = (address: string, preferred = false) =>
    decodeValidator({ address, name: address, preferred });
  const { mechanics } = yieldApiYieldDtoFixture();
  const validatorYield = yieldApiYieldFixture({
    mechanics: {
      ...mechanics,
      requiresValidatorSelection: true,
      arguments: {
        enter: {
          fields: [
            {
              name: "validatorAddresses",
              type: "string",
              label: "Validators",
              required: true,
              isArray: true,
            },
          ],
        },
        exit: { fields: [] },
      },
    },
  });
  const blocked = [validator("kiln-0"), validator("kiln-1")];
  const searchInput = HtmlLocator.role("combobox", {
    name: "Search for validators by address or name",
  });
  const nothingFound = Locator.text("No validators found");
  const loading = Locator.attr("aria-busy", "true");
  /** The first pages hold only validators the host blocks. */
  const reads = (last: ReadonlyArray<EarnValidator>): EarnReads => ({
    ...loaded(),
    catalog: Effect.succeed([validatorYield]),
    preferred: () => Effect.succeed([validator("chosen", true)]),
    search: (page) =>
      Effect.succeed(
        page < 2
          ? { items: [blocked[page]!], more: true }
          : { items: last, more: false }
      ),
  });
  const placement = {
    arrangement: "split",
    host: {
      layout: "dashboard",
      yieldGrouping: "flat",
      validatorsConfig: { ethereum: { blocked: ["kiln-0", "kiln-1"] } },
    },
  } as const;
  const searchKiln = Effect.fnUntraced(function* (play: EarnPlay) {
    yield* play.click(button("Manage validators"));
    yield* play.type(searchInput, "kiln");
    yield* TestClock.adjust("300 millis");
  });

  it.effect("reads on until a page holds an eligible one", () =>
    earnPlay(
      reads([validator("kiln-2")]),
      ({ play }) =>
        Effect.gen(function* () {
          yield* searchKiln(play);
          yield* TestClock.adjust("1 second");
          yield* play.expect(Locator.testId("kiln-2")).toExist();
          yield* play.expect(Locator.testId("kiln-0")).toBeAbsent();
        }),
      placement
    )
  );

  it.effect("loads meanwhile, and finds none only after the last page", () => {
    const api = reads([]);
    const { search } = api;
    const last = Deferred.makeUnsafe<void>();
    api.search = (page) =>
      page < 2
        ? search!(page, validatorYield.id)
        : Effect.andThen(
            Deferred.await(last),
            search!(page, validatorYield.id)
          );
    return earnPlay(
      api,
      ({ play }) =>
        Effect.gen(function* () {
          yield* searchKiln(play);
          yield* TestClock.adjust("1 second");
          yield* play.expect(nothingFound).toBeAbsent();
          yield* play
            .expect(Locator.inside(HtmlLocator.role("dialog"), loading))
            .toExist();

          yield* Deferred.succeed(last, undefined);
          yield* TestClock.adjust("1 second");
          yield* play.expect(nothingFound).toExist();
        }),
      placement
    );
  });

  for (const failing of [0, 2]) {
    it.effect(`says page ${failing} couldn't be loaded, with Retry`, () => {
      const api = reads([validator("kiln-2")]);
      const { search } = api;
      api.search = (page) =>
        page < failing
          ? search!(page, validatorYield.id)
          : Effect.fail(unreachable("validators"));
      return earnPlay(
        api,
        ({ play }) =>
          Effect.gen(function* () {
            yield* searchKiln(play);
            yield* TestClock.adjust("1 second");
            yield* play
              .expect(Locator.text("Couldn't load validators"))
              .toExist();
            yield* play.expect(nothingFound).toBeAbsent();

            api.search = search!;
            yield* play.click(button("Try again"));
            yield* TestClock.adjust("1 second");
            yield* play.expect(Locator.testId("kiln-2")).toExist();
            yield* play.expect(button("Try again")).toBeAbsent();
          }),
        placement
      );
    });
  }

  it.effect(
    "says the allowed validators couldn't be loaded, with Retry",
    () => {
      const api = reads([]);
      api.named = Effect.fail(unreachable("validators"));
      return earnPlay(
        api,
        ({ play }) =>
          Effect.gen(function* () {
            const failed = Locator.text("Couldn't load validators");
            yield* play.click(button("Manage validators"));
            yield* TestClock.adjust("1 second");
            yield* play.expect(failed).toExist();

            api.named = Effect.succeed([validator("kiln-3")]);
            yield* play.click(button("Try again"));
            yield* TestClock.adjust("1 second");
            yield* play.expect(failed).toBeAbsent();
            yield* play.expect(Locator.testId("kiln-3")).toExist();
          }),
        {
          ...placement,
          host: {
            ...placement.host,
            validatorsConfig: { ethereum: { allowed: ["kiln-3"] } },
          },
        }
      );
    }
  );

  it.effect("alerts to validators missing from the ones it lists", () => {
    const api = reads([]);
    api.named = Effect.fail(unreachable("validators"));
    return earnPlay(
      api,
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Manage validators"));
          yield* TestClock.adjust("1 second");
          yield* play
            .expect(HtmlLocator.role("alert"))
            .toHaveText(/Couldn't load more validators/);
        }),
      {
        ...placement,
        host: {
          ...placement.host,
          validatorsConfig: { ethereum: { preferred: ["kiln-3"] } },
        },
      }
    );
  });

  describe.each(["stacked", "split"] as const)(
    "for the one a link names, %s",
    (arrangement) => {
      const failure = Locator.testId("linked-validator-failed");
      const retry = Locator.inside(failure, button("Try again"));
      const linked = {
        arrangement,
        href: `https://host.test/?tab=earn&network=ethereum&yieldId=${validatorYield.id}&validator=linked`,
      };

      it.effect("says it couldn't be loaded, with Retry", () => {
        const api = reads([]);
        api.search = () => Effect.fail(unreachable("validators"));
        const answered = Deferred.makeUnsafe<void>();
        return earnPlay(
          api,
          ({ play }) =>
            Effect.gen(function* () {
              yield* TestClock.adjust("1 second");
              yield* play
                .expect(failure)
                .toHaveText(/Couldn't load the validator from your link/);

              api.search = () =>
                Effect.as(Deferred.await(answered), {
                  items: [validator("linked")],
                  more: false,
                });
              yield* play.focus(retry);
              yield* play.click(retry);
              yield* play.expect(retry).toBeFocused();

              yield* Deferred.succeed(answered, undefined);
              yield* TestClock.adjust("1 second");
              yield* play.expect(failure).toBeAbsent();
              yield* play
                .expect(Locator.text("linked", { exact: true }))
                .toExist();
            }),
          linked
        );
      });

      it.effect("says nothing failed when the yield doesn't have it", () => {
        const api = reads([]);
        api.search = () => Effect.succeed({ items: [], more: false });
        return earnPlay(
          api,
          ({ play }) =>
            Effect.gen(function* () {
              yield* play.type(amountInput, "1");
              yield* TestClock.adjust("1 second");
              yield* play.expect(button("Select a validator")).toExist();
              yield* play.expect(failure).toBeAbsent();
            }),
          linked
        );
      });
    }
  );

  it.effect("reads on in a search the user comes back to", () => {
    const api = reads([validator("kiln-2")]);
    const { search } = api;
    const second = Deferred.makeUnsafe<void>();
    api.search = (page) =>
      page === 1
        ? Effect.andThen(
            Deferred.await(second),
            search!(page, validatorYield.id)
          )
        : search!(page, validatorYield.id);
    return earnPlay(
      api,
      ({ play }) =>
        Effect.gen(function* () {
          yield* searchKiln(play);
          yield* play.type(searchInput, "");
          yield* Deferred.succeed(second, undefined);
          yield* TestClock.adjust("1 second");
          yield* play.type(searchInput, "kiln");
          yield* TestClock.adjust("2 seconds");
          yield* play.expect(Locator.testId("kiln-2")).toExist();
        }),
      placement
    );
  });
});

describe("The identity verification a yield needs", () => {
  const { mechanics } = yieldApiYieldDtoFixture();
  const verified = yieldApiYieldFixture({
    mechanics: { ...mechanics, requirements: { kycRequired: true } },
  });
  const notice = Locator.attr("data-testid", /^kyc-gate-card/);
  const checkStatus = button("Check status");

  it.effect(
    "keeps focus on Check status while the status is read again",
    () => {
      const reads: EarnReads = {
        ...loaded(),
        catalog: Effect.succeed([verified]),
        kyc: Effect.succeed({ kycStatus: "pending" }),
      };
      return earnPlay(reads, ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(notice).toHaveText(/under review/);
          yield* play.expect(HtmlLocator.role("status")).toBeAbsent();

          const answered = yield* Deferred.make<void>();
          reads.kyc = Effect.as(Deferred.await(answered), {
            kycStatus: "rejected" as const,
          });
          yield* play.focus(checkStatus);
          yield* play.click(checkStatus);
          yield* play.expect(notice).toHaveText(/Confirming/);
          yield* play.expect(checkStatus).toBeFocused();

          yield* Deferred.succeed(answered, undefined);
          yield* play
            .expect(Locator.and(notice, HtmlLocator.role("status")))
            .toHaveText(/not approved/);
          yield* play.expect(checkStatus).toBeFocused();
        })
      );
    }
  );
});

it.effect("A sheet opens again with every yield listed", () => {
  const named = (id: string, name: string) => {
    const fixture = yieldApiYieldFixture({ id });
    return { ...fixture, metadata: { ...fixture.metadata, name } };
  };
  return earnPlay(
    {
      ...loaded(),
      catalog: Effect.succeed([
        named("ethereum-eth-pool", "Lido pool"),
        named("ethereum-eth-vault", "Morpho vault"),
      ]),
    },
    ({ play }) =>
      Effect.gen(function* () {
        const listed = HtmlLocator.role("option", { name: /Morpho vault/ });
        const others = HtmlLocator.role("option", { name: /Lido pool/ });
        yield* play.click(Locator.testId("select-opportunity"));
        yield* play.expect(others).toExist();
        yield* play.type(
          HtmlLocator.role("combobox", { name: "Search" }),
          "morpho"
        );
        yield* play.expect(others).toBeAbsent();
        yield* play.click(listed);

        yield* play.click(Locator.testId("select-opportunity"));
        yield* play.expect(others).toExist();
      })
  );
});

it.effect("The yields keep their chosen order when Earn opens again", () => {
  const yieldOf = (id: string, name: string, total: number) => {
    const fixture = yieldApiYieldFixture({
      id,
      rewardRate: { components: [], rateType: "APY", total },
    });
    return { ...fixture, metadata: { ...fixture.metadata, name } };
  };
  return earnPlay(
    {
      ...loaded(),
      catalog: Effect.succeed([
        yieldOf("ethereum-eth-low", "Low rate", 0.02),
        yieldOf("ethereum-eth-high", "High rate", 0.08),
      ]),
    },
    ({ play }) =>
      Effect.gen(function* () {
        const sortedBy = (order: string) =>
          HtmlLocator.role("combobox", { name: `Sort yields: ${order}` });
        yield* play.click(Locator.testId("select-opportunity"));
        yield* play.click(sortedBy("Recommended"));
        yield* play.click(HtmlLocator.role("option", { name: "Highest rate" }));
        yield* play.click(button("Leave Earn and return"));

        yield* play.click(Locator.testId("select-opportunity"));
        yield* play.expect(sortedBy("Highest rate")).toExist();
      })
  );
});

it.effect(
  "A confidential token's declined reveal says nothing of another token",
  () => {
    const first = confidentialYieldFixture();
    const cUsdc = first.inputTokens[0]!;
    const address = "0x7777777777777777777777777777777777777778";
    const { enter = [], exit = [] } = first.executionContracts ?? {};
    const second = confidentialYieldFixture({
      id: "ethereum-sepolia-usdt-zama-confidential-vault",
      inputTokens: [
        {
          ...yieldApiYieldDtoFixture().token,
          address,
          decimals: 6,
          name: "Confidential USDT",
          network: "ethereum-sepolia",
          symbol: "cUSDT",
        },
      ],
      executionContracts: {
        enter: [address, ...enter.slice(1)],
        exit: [...exit],
      },
    });
    const connection = {
      ...connectedWallet(),
      network: "ethereum-sepolia",
    } as const;
    return earnPlay(
      {
        ...loaded(),
        catalog: Effect.succeed([first, second]),
        tokens: [
          { token: cUsdc, availableYields: [first.id] },
          { token: second.inputTokens[0]!, availableYields: [second.id] },
        ],
        balances: Effect.succeed([]),
        reveal: () => Effect.succeed("declined"),
      },
      ({ play }) =>
        Effect.gen(function* () {
          const choose = Effect.fnUntraced(function* (symbol: string) {
            yield* play.click(Locator.testId("select-token"));
            yield* play.click(
              HtmlLocator.role("option", { name: new RegExp(`^${symbol}`) })
            );
          });
          yield* choose("cUSDC");
          yield* play.click(button("Reveal"));
          yield* play.expect(enabledButton("Retry")).toExist();

          yield* choose("cUSDT");
          yield* play.expect(enabledButton("Reveal")).toExist();
          yield* choose("cUSDC");
          yield* play.expect(enabledButton("Retry")).toExist();
        }),
      { wallet: walletShare(connection) }
    );
  }
);

describe("The validators of a newly chosen yield", () => {
  const validator = (address: string) =>
    decodeValidator({ address, name: address, preferred: true });
  const { mechanics } = yieldApiYieldDtoFixture();
  const validatorYield = (id: string, name: string) => {
    const fixture = yieldApiYieldFixture({
      id,
      mechanics: {
        ...mechanics,
        requiresValidatorSelection: true,
        arguments: {
          enter: {
            fields: [
              {
                name: "validatorAddress",
                type: "string",
                label: "Validator",
                required: true,
              },
            ],
          },
          exit: { fields: [] },
        },
      },
    });
    return { ...fixture, metadata: { ...fixture.metadata, name } };
  };
  const first = validatorYield("ethereum-eth-first", "First pool");
  const second = validatorYield("ethereum-eth-second", "Second pool");
  const firstOnly = Locator.text("first-only");
  const searchInput = HtmlLocator.role("combobox", {
    name: "Search for validators by address or name",
  });
  const waitingButton = Locator.and(
    HtmlLocator.role("button"),
    Locator.attr("aria-busy", "true")
  );
  /** Each yield has its own validator; the second's load once `answered`. */
  const reads = (answered: Deferred.Deferred<void>): EarnReads => {
    const own = <A>(yieldId: string, ofFirst: A, ofSecond: A) =>
      yieldId === first.id
        ? Effect.succeed(ofFirst)
        : Effect.as(Deferred.await(answered), ofSecond);
    return {
      ...loaded(),
      catalog: Effect.succeed([first, second]),
      preferred: (yieldId) =>
        own(yieldId, [validator("first-only")], [validator("second-only")]),
      search: (_, yieldId) =>
        own(
          yieldId,
          { items: [validator("first-found")], more: false },
          { items: [validator("second-found")], more: false }
        ),
    };
  };
  const chooseSecond = Effect.fnUntraced(function* (play: EarnPlay) {
    yield* play.click(Locator.testId("select-opportunity"));
    yield* play.click(HtmlLocator.role("option", { name: /Second pool/ }));
  });

  it.effect("hold the button until they load", () => {
    const answered = Deferred.makeUnsafe<void>();
    return earnPlay(reads(answered), ({ play }) =>
      Effect.gen(function* () {
        yield* play.expect(firstOnly).toExist();
        yield* chooseSecond(play);
        yield* play.type(amountInput, "1.5");
        yield* play.expect(firstOnly).toBeAbsent();
        yield* play.expect(waitingButton).toExist();

        yield* Deferred.succeed(answered, undefined);
        yield* play.expect(Locator.text("second-only")).toExist();
        yield* play.expect(waitingButton).toBeAbsent();
        yield* play.expect(enabledButton("Stake")).toExist();
      })
    );
  });

  it.effect("are the only ones a search lists, without a flash", () => {
    const answered = Deferred.makeUnsafe<void>();
    return earnPlay(reads(answered), ({ play }) =>
      Effect.gen(function* () {
        const search = Effect.fnUntraced(function* (text: string) {
          yield* play.type(searchInput, text);
          yield* TestClock.adjust("1 second");
        });
        yield* play.click(button("Change"));
        yield* search("found");
        yield* play.expect(Locator.testId("first-found")).toExist();
        // The last matches stay while the next search of the yield runs.
        yield* play.type(searchInput, "foun");
        yield* play.expect(Locator.testId("first-found")).toExist();
        yield* play.click(button("Close"));

        yield* chooseSecond(play);
        yield* play.click(button("Change"));
        yield* search("found");
        yield* play.expect(Locator.testId("first-found")).toBeAbsent();

        yield* Deferred.succeed(answered, undefined);
        yield* TestClock.adjust("1 second");
        yield* play.expect(Locator.testId("second-found")).toExist();
      })
    );
  });
});
