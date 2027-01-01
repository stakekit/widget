import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import {
  ProviderId,
  ValidatorAddress,
} from "../../../../src/domain/identity/identifiers.ts";
import { EarnEntryKey } from "../../../../src/features/earn/components/earn-entry-key.ts";
import {
  EarnPageEvents,
  EarnPageNoDeps as Page,
} from "../../../../src/features/earn/components/earn-page.ts";
import type { EarnEntryState } from "../../../../src/features/earn/model/earn-selection/entry-state.ts";
import { MountAnimationKey } from "../../../../src/features/mount-animation/index.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { validatorsAtAddressesArgs } from "../../../../src/queries/validator-directory/validator-directory.ts";
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import {
  yieldApiProviderFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { pricesOf, scanOf } from "../../../support/earn-reads.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

/** The Dashboard Layout's arrangement: the form beside the details. */
const split = { arrangement: "split", category: null } as const;

type EnterField = Readonly<{
  name: "validatorAddresses" | "providerId";
  required: boolean;
  isArray?: boolean;
  options?: ReadonlyArray<string>;
}>;

/** An ETH yield whose enter action takes `field`. */
const yieldEntering = (id: string, field: EnterField) =>
  yieldApiYieldFixture({
    id,
    rewardRate: { components: [], rateType: "APY", total: 0.04 },
    mechanics: {
      ...yieldApiYieldDtoFixture().mechanics,
      requiresValidatorSelection: field.name === "validatorAddresses",
      arguments: {
        enter: {
          fields: [{ type: "string", label: field.name, ...field }],
        },
        exit: { fields: [] },
      },
    },
  });

const validator = (address: string, name: string) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({ address, name, preferred: true })
  );

/** A validator at `address` earning `rate`, preferred by the API or not. */
const rated = (address: string, rate: number, preferred = false) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({
      address,
      name: address,
      preferred,
      rewardRate: { rateType: "APR", total: rate },
    })
  );

/** The split page for `host` with `selected` the only yield, nothing connected. */
const scene = (
  selected: EarnYieldWithProvider,
  host: HostInput = { apiKey: "key" }
) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Page, split);
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(host))
      .shared(WalletKey, walletShare())
      .shared(EarnEntryKey, null)
      .shared(MountAnimationKey, { finished: true, revealReady: true })
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("tokenOffers", [])
      .loaded("tokenCatalog", [
        { token: selected.token, availableYields: [selected.id] },
      ])
      .emitted(EarnPageEvents.TokensReady())
      .loaded("tokenYields", { items: [selected], missingYieldIds: [] })
      .keepPending("entryPrices");
  });

/** A yield the user stakes with several validators. */
const severalValidators = yieldEntering("ethereum-eth-validators", {
  name: "validatorAddresses",
  required: true,
  isArray: true,
});

/**
 * The test ids of the options matching `testId`, in the order the view lists
 * them; the validator sheet's are validator keys, which `testId` matches by
 * default, leaving out the yield sheet's.
 */
const listedOptions = (
  s: {
    readonly all: (locator: Locator.Locator) => ReadonlyArray<Locator.Node>;
  },
  testId = /^(?!select-opportunity__item_)/
) =>
  s
    .all(
      Locator.and(
        HtmlLocator.role("option"),
        Locator.attr("data-testid", testId)
      )
    )
    .map((node) => node.attrs?.["data-testid"]);

/** The args the page reads the validator search with. */
const searchArgs = (s: {
  readonly current: {
    readonly queryInfo: () => ReadonlyArray<{ name: string; args: unknown }>;
  };
}) =>
  s.current.queryInfo().find(({ name }) => name === "searchedValidators")?.args;

/** The entry the page last sent its owner. */
const sentEntry = (s: {
  readonly current: { readonly sent: ReadonlyArray<Component.Send> };
  sent: (provider: typeof EarnEntryKey, message: never) => unknown;
}): EarnEntryState => {
  const send = s.current.sent.at(-1);
  if (send === undefined) throw new Error("The page sent nothing");
  const { entry } = send.message as { readonly entry: EarnEntryState };
  s.sent(EarnEntryKey, send.message as never);
  return entry;
};

const openSheet = HtmlLocator.role("dialog");
/** The open sheet's search; the closed sheets keep theirs out of reach. */
const searchInput = HtmlLocator.role("combobox", {
  name: "Search for validators by address or name",
});

describe("Split Earn page validator sheet", () => {
  it.effect(
    "opens from the chosen validators' card and keeps a search that finds none",
    () =>
      Effect.gen(function* () {
        const s = yield* scene(
          yieldEntering("ethereum-eth-validators", {
            name: "validatorAddresses",
            required: true,
            isArray: true,
          })
        );
        s.loaded("preferredValidators", [
          validator("0xa", "Kiln"),
          validator("0xb", "P2P"),
        ])
          .loaded("directoryValidators", [
            { yieldId: severalValidators.id, items: [], next: null },
          ])
          .expect(Locator.text("Kiln", { exact: true }))
          .toExist()
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .resolve(TrackEvent, Component.noop)
          .type(searchInput, "missing validator")
          .loaded("searchedValidators", [
            { yieldId: severalValidators.id, items: [], next: null },
          ])
          .expect(searchInput)
          .toHaveValue("missing validator")
          .expect(Locator.text("No validators found"))
          .toExist();
      })
  );

  describe("under a Validator Policy, in the Dashboard Layout", () => {
    const apiPreferred = rated("api-preferred", 0.07, true);
    const hostFirst = rated("host-first", 0.03);
    const hostSecond = rated("host-second", 0.05);
    const other = rated("other", 0.06);
    /** The sheet open over the directory under `policy`. */
    const opened = (policy: Readonly<Record<string, unknown>>) =>
      Effect.gen(function* () {
        const s = yield* scene(severalValidators, {
          apiKey: "key",
          layout: "dashboard",
          yieldGrouping: "flat",
          validatorsConfig: {
            ethereum: { preferred: ["host-first", "host-second"], ...policy },
          },
        });
        const [batch] = validatorsAtAddressesArgs({
          addresses: ["host-first", "host-second"].map((address) =>
            ValidatorAddress.make(address)
          ),
          status: "active",
          yieldId: severalValidators.id,
        });
        if (batch === undefined) throw new Error("No lookup batch");
        return s
          .loaded("preferredValidators", [apiPreferred])
          .loaded("directoryValidators", [
            {
              yieldId: severalValidators.id,
              items: [hostFirst, hostSecond, other],
              next: null,
            },
          ])
          .loaded("namedValidators", batch, [hostFirst, hostSecond])
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .resolve(TrackEvent, Component.noop);
      });

    it.effect("orders each group by reward rate without a listed order", () =>
      Effect.gen(function* () {
        const s = yield* opened({});
        assert.deepStrictEqual(listedOptions(s), [
          "api-preferred",
          "host-second",
          "host-first",
          "other",
        ]);
      })
    );

    it.effect(
      "keeps the policy's ranked validators first, then orders the rest by reward rate",
      () =>
        Effect.gen(function* () {
          const s = yield* opened({ preferredOrder: "listed" });
          assert.deepStrictEqual(listedOptions(s), [
            "host-first",
            "host-second",
            "api-preferred",
            "other",
          ]);
        })
    );
  });

  describe("pages the host's policy leaves empty", () => {
    const blocking = (...blocked: ReadonlyArray<string>): HostInput => ({
      apiKey: "key",
      validatorsConfig: { ethereum: { blocked } },
    });
    const page = (address: string, more = true) => ({
      yieldId: severalValidators.id,
      items: [rated(address, 0.05)],
      next: more ? { list: 100, name: null, address: null } : null,
    });
    /** The whole list asked for, its second page still loading. */
    const viewingAll = (host: HostInput) =>
      Effect.map(scene(severalValidators, host), (s) =>
        s
          .loaded("preferredValidators", [])
          .loaded("directoryValidators", [page("first")])
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .resolve(TrackEvent, Component.noop)
          .click(HtmlLocator.role("button", { name: "View all" }))
          .resolve(TrackEvent, Component.noop)
      );

    it.effect("are read past once a search that held them up is cleared", () =>
      Effect.gen(function* () {
        const s = yield* viewingAll(blocking("first", "second"));
        s.keepPending("directoryValidators")
          .type(searchInput, "kiln")
          .loadedMore("directoryValidators", page("second"))
          .loaded("searchedValidators", [
            { yieldId: severalValidators.id, items: [], next: null },
          ])
          .type(searchInput, "")
          .loadedMore("directoryValidators", page("third", false));
        assert.deepStrictEqual(listedOptions(s), ["third"]);
      })
    );

    it.effect("are read past once the policy changes", () =>
      Effect.gen(function* () {
        const s = yield* viewingAll({ apiKey: "key" });
        s.loadedMore("directoryValidators", page("second"))
          .shared(
            WidgetInstanceKey,
            yield* instanceShare(blocking("first", "second"))
          )
          .loadedMore("directoryValidators", page("third", false));
        assert.deepStrictEqual(listedOptions(s), ["third"]);
      })
    );
  });

  describe("search under a Validator Policy", () => {
    const directory = Array.from({ length: 150 }, (_, index) =>
      rated(`validator-${index}`, 0.05)
    );
    const matching = (search: string) =>
      directory.filter(({ address }) => address.includes(search));
    /** The sheet searching `search`, its matches loaded page by page. */
    const searched = (search: string, pages: ReadonlyArray<number>) =>
      Effect.gen(function* () {
        const s = yield* scene(severalValidators, {
          apiKey: "key",
          validatorsConfig: {
            ethereum: {
              preferred: ["validator-140", "validator-12"],
              preferredOrder: "listed",
            },
          },
        });
        const found = matching(search);
        return s
          .keepPending("namedValidators")
          .loaded("preferredValidators", [])
          .loaded("directoryValidators", [
            { yieldId: severalValidators.id, items: [], next: null },
          ])
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .resolve(TrackEvent, Component.noop)
          .type(searchInput, search)
          .loaded(
            "searchedValidators",
            pages.map((start, index) => ({
              yieldId: severalValidators.id,
              items: found.slice(start, pages[index + 1]),
              next: null,
            }))
          );
      });

    it.effect("ranks search results by the policy's preferred order", () =>
      Effect.gen(function* () {
        const s = yield* searched("validator-1", [0]);
        assert.deepStrictEqual(listedOptions(s).slice(0, 3), [
          "validator-140",
          "validator-12",
          "validator-1",
        ]);
      })
    );

    it.effect("ranks search results across every loaded page", () =>
      Effect.gen(function* () {
        // validator-12 on the first page, validator-140 on the second.
        const s = yield* searched("validator", [0, 100]);
        assert.deepStrictEqual(listedOptions(s).slice(0, 3), [
          "validator-140",
          "validator-12",
          "validator-0",
        ]);
      })
    );

    /** The two ways Earn orders validators: condensed ranks by rate. */
    const orders = {
      full: { apiKey: "key" },
      condensed: { apiKey: "key", layout: "dashboard", yieldGrouping: "flat" },
    } as const satisfies Record<string, HostInput>;
    /** What the sheet lists for a search under `policy` that finds `found`. */
    const foundUnder = (
      host: HostInput,
      policy: Readonly<Record<string, unknown>> | undefined,
      found: ReadonlyArray<EarnValidator>,
      selected = severalValidators
    ) =>
      Effect.gen(function* () {
        const s = yield* scene(selected, {
          ...host,
          validatorsConfig: policy ? { ethereum: policy } : {},
        });
        // The lookup of the validators a policy names never answers here.
        if (policy?.preferred) s.keepPending("namedValidators");
        return s
          .loaded("preferredValidators", [rated("listed-yuma", 0.01, true)])
          .loaded("directoryValidators", [
            { yieldId: severalValidators.id, items: [], next: null },
          ])
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .resolve(TrackEvent, Component.noop)
          .type(searchInput, "kiln")
          .loaded("searchedValidators", [
            { yieldId: selected.id, items: found, next: null },
          ]);
      });

    for (const [order, host] of Object.entries(orders)) {
      it.effect(`leaves a blocked validator out of a ${order} search`, () =>
        Effect.gen(function* () {
          const s = yield* foundUnder(host, { blocked: ["kiln-blocked"] }, [
            rated("kiln-blocked", 0.09),
            rated("kiln", 0.05),
          ]);
          assert.deepStrictEqual(listedOptions(s), ["kiln"]);
        })
      );

      it.effect(`marks the policy's own preferred in a ${order} search`, () =>
        Effect.gen(function* () {
          const s = yield* foundUnder(
            host,
            {
              preferred: ["kiln-host"],
              mergePreferredWithDefault: false,
            },
            [rated("kiln-api", 0.09, true), rated("kiln-host", 0.05)]
          );
          assert.deepStrictEqual(listedOptions(s), ["kiln-host", "kiln-api"]);
        })
      );

      it.effect.each(["bittensor-native-staking", "bittensor-subnet-staking"])(
        `lists only Yuma's subnets in a ${order} search of %s`,
        (id) =>
          Effect.gen(function* () {
            const s = yield* foundUnder(
              host,
              undefined,
              [rated("kiln", 0.09), rated("kiln-yuma", 0.05)],
              yieldEntering(id, {
                name: "validatorAddresses",
                required: true,
                isArray: true,
              })
            );
            assert.deepStrictEqual(listedOptions(s), ["kiln-yuma"]);
          })
      );
    }
  });

  it.effect(
    "searches the trimmed query, keeping a validator chosen from it once the search clears",
    () =>
      Effect.gen(function* () {
        const catalog = rated("catalog", 0.05, true);
        const beta = rated("beta", 0.05);
        const s = yield* scene(severalValidators);
        s.loaded("preferredValidators", [catalog])
          // The directory holds more past its first page.
          .loaded("directoryValidators", [
            {
              yieldId: severalValidators.id,
              items: [],
              next: { list: 100, name: null, address: null },
            },
          ])
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .resolve(TrackEvent, Component.noop)
          .type(searchInput, "  Alpha  ")
          .keepPending("searchedValidators");
        assert.include(searchArgs(s), { search: "Alpha" });

        s.type(searchInput, "Beta");
        assert.include(searchArgs(s), { search: "Beta" });
        s.loaded("searchedValidators", [
          { yieldId: severalValidators.id, items: [beta], next: null },
        ]);
        assert.deepStrictEqual(listedOptions(s), ["beta"]);

        s.click(Locator.testId("beta")).expectExact(
          TrackEvent.make({
            detail: {
              event: "Validator selected",
              properties: {
                validatorName: "beta",
                validatorAddress: beta.address,
              },
            },
          })
        );
        const entry = sentEntry(s);
        s.resolve(TrackEvent, Component.noop);
        assert.deepStrictEqual(
          entry.entered.selectedValidators?.map(({ key }) => key),
          ["catalog", "beta"]
        );
        s.shared(EarnEntryKey, entry).type(searchInput, "");

        assert.deepStrictEqual(listedOptions(s), ["catalog"]);
        s.expect(Locator.text("beta", { exact: true })).toExist();
      })
  );
});

describe("Split Earn page provider options", () => {
  const options = yieldEntering("ethereum-eth-provider-options", {
    name: "providerId",
    required: true,
    options: ["P2P", "OTHER"],
  });

  it.effect("chooses among the advertised provider options", () =>
    Effect.gen(function* () {
      const s = yield* scene(options);
      s.expect(Locator.text("P2P", { exact: true }))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Change" }))
        .click(Locator.testId("select-provider-option-OTHER"))
        .expect(openSheet)
        .toBeAbsent();
      assert.strictEqual(sentEntry(s).entered.selectedProviderOption, "OTHER");
    })
  );

  it.effect("offers no change for a single provider option", () =>
    Effect.gen(function* () {
      const s = yield* scene(
        yieldEntering("ethereum-eth-provider-option", {
          name: "providerId",
          required: true,
          options: ["P2P"],
        })
      );
      s.expect(Locator.text("P2P", { exact: true }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Change" }))
        .toBeAbsent();
    })
  );

  it.effect(
    "lists optional options in advertised order, named by their known providers",
    () =>
      Effect.gen(function* () {
        const s = yield* scene(
          yieldEntering("ethereum-eth-optional-providers", {
            name: "providerId",
            required: false,
            options: ["unlisted-operator", "P2P"],
          })
        );
        s.loaded(
          "providers",
          new Map([
            [
              ProviderId.make("P2P"),
              yieldApiProviderFixture({ id: "P2P", name: "P2P.org" }),
            ],
          ])
        ).click(HtmlLocator.role("button", { name: "Change" }));
        assert.deepStrictEqual(
          s
            .all(Locator.attr("data-testid", /^select-provider-option-/))
            .map((node) => node.attrs?.["data-testid"]),
          [
            "select-provider-option-unlisted-operator",
            "select-provider-option-P2P",
          ]
        );
        s.expect(Locator.testId("select-provider-option-P2P"))
          .toHaveText(/P2P\.org/)
          .expect(Locator.testId("select-provider-option-unlisted-operator"))
          .toHaveText(/unlisted-operator/);
      })
  );
});

describe("Split Earn page token choice", () => {
  it.effect("holds the button until the chosen token's yields answer", () =>
    Effect.gen(function* () {
      const token = yieldApiYieldFixture().token;
      const own = yieldApiYieldFixture({
        id: "ethereum-usdc-own-staking",
        token: { ...token, address: "0xusdc", symbol: "USDC" },
      });
      const shared = yieldApiYieldFixture({
        id: "ethereum-eth-shared-staking",
        inputTokens: [token, own.token],
      });
      const s = yield* HtmlScene.make(Page, split);
      const busy = Locator.and(
        HtmlLocator.role("button"),
        Locator.attr("aria-busy", "true")
      );
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .shared(EarnEntryKey, null)
        .shared(MountAnimationKey, { finished: true, revealReady: true })
        .loaded("providers", new Map())
        .loaded("campaigns", [])
        .loaded("positions", walletPositions([]))
        .loaded(
          "balances",
          scanOf([
            { token, amount: "5" },
            { token: own.token, amount: "5" },
          ])
        )
        .loaded("tokenOffers", [])
        .loaded("tokenCatalog", [
          { token, availableYields: [shared.id] },
          { token: own.token, availableYields: [own.id, shared.id] },
        ])
        .loaded("balancePrices", pricesOf({}, [token, own.token]))
        .emitted(EarnPageEvents.TokensReady())
        .loaded("tokenYields", { items: [shared], missingYieldIds: [] })
        .keepPending("entryPrices")
        .keepPending("reserveSimulation")
        .expect(busy)
        .toBeAbsent()
        .click(
          Locator.inside(
            Locator.testId("stake-token-section"),
            HtmlLocator.role("button", { name: "ETH" })
          )
        )
        .resolve(TrackEvent, Component.noop)
        .click(HtmlLocator.role("option", { name: /USDC/ }));
      const entry = sentEntry(s);
      s.resolve(TrackEvent, Component.noop)
        .shared(EarnEntryKey, entry)
        .keepPending("tokenYields")
        .keepPending("entryPrices")
        .expect(busy)
        .toExist()
        // Whatever else settles meanwhile says nothing about them.
        .shared(WidgetInstanceKey, yield* instanceShare())
        .expect(busy)
        .toExist()
        .loaded("tokenYields", { items: [own, shared], missingYieldIds: [] })
        .keepPending("entryPrices")
        .keepPending("reserveSimulation")
        .expect(busy)
        .toBeAbsent();
    })
  );
});
