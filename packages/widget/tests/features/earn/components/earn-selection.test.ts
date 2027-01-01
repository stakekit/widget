/**
 * Earn's selection as the Earn page resolves it from its query results:
 * the default token, yield and category, init params, host preferences and
 * the form the user's changes leave.
 */
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import type { EarnYield } from "../../../../src/domain/earn/yield-schema.ts";
import {
  ProviderId,
  ProviderOption,
} from "../../../../src/domain/identity/identifiers.ts";
import {
  hostTokenKey,
  tokenString,
} from "../../../../src/domain/token/token.ts";
import { earnYieldSelection } from "../../../../src/features/earn/model/earn-page.ts";
import {
  selectCatalogYield,
  selectCategory,
  selectProviderOption,
  selectToken,
  setAmount,
} from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import type { EarnSelectionView } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { clearEarnAmountsOnWorkflowStart } from "../../../../src/features/earn/model/entry-owner.ts";
import { disconnectedNormalizedWalletState } from "../../../../src/services/wallet/wallet-state.ts";
import {
  confidentialYieldFixture,
  yieldApiProviderFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import {
  catalogOf,
  earnReads,
  type EarnResolver,
  type FakeEarnApi,
  loading,
  positionIn,
  pricesOf,
  shownEntry,
} from "../../../support/earn-reads.ts";
import { unreachable } from "../../../support/queries.ts";
import { connectedWallet } from "../../../support/wallet.ts";

const firstYield = yieldApiYieldFixture();
const usdcAddress = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
// Tie the USDC yields on rate so directory order breaks the ranking tie.
const usdcRate = { total: 0.03 };
const secondYield = yieldApiYieldFixture({
  id: "ethereum-usdc-lending",
  rewardRate: usdcRate,
  token: {
    ...yieldApiYieldDtoFixture().token,
    address: usdcAddress.toLowerCase(),
    name: "USD Coin",
    symbol: "USDC",
  },
});
const eth = firstYield.token;
const usdc = secondYield.token;

/** The ETH and USDC yields, with the wallet holding `eth` and `usdc`. */
const api = ({
  eth: ethAmount = "2",
  usdc: usdcAmount = "1",
  ...rest
}: FakeEarnApi & { readonly eth?: string; readonly usdc?: string } = {}) =>
  ({
    catalog: catalogOf([firstYield, secondYield]),
    yields: [firstYield, secondYield],
    prices: { USDC: 1 },
    balances: [
      { token: eth, amount: ethAmount, availableYields: [firstYield.id] },
      { token: usdc, amount: usdcAmount, availableYields: [secondYield.id] },
    ],
    ...rest,
  }) satisfies FakeEarnApi;

const deepLink = (query: string) => `https://host.test/?tab=earn&${query}`;

const selected = ({ selection }: EarnSelectionView) => ({
  token: selection.token?.token.symbol,
  yieldId: selection.yield?.id,
});

const tokenList = (view: EarnSelectionView) =>
  view.resources.tokenOptions.items.map(({ amount, source, token }) => ({
    amount: amount?.toFixed() ?? null,
    source,
    symbol: token.symbol,
  }));

describe("Earn selection", () => {
  it("waits for the first balance scan before choosing the initial token", () => {
    const earn = earnReads();
    expect(
      earn.resolve(api({ balances: loading() })).view.selection.token
    ).toBe(null);

    const { view } = earn.resolve(
      api({ balances: [{ token: usdc, amount: "5" }] })
    );
    expect(view.selection.token?.token.symbol).toBe("USDC");
  });

  it("keeps browsing available with unknown amounts after the balance scan fails", () => {
    const { reads, view } = earnReads().resolve(
      api({ balances: AsyncResult.fail(unreachable("token-balances-scan")) })
    );

    expect(tokenList(view).map(({ amount }) => amount)).toEqual([null, null]);
    expect(shownEntry(view).cta).toMatchObject({
      _tag: "Submit",
      disabled: true,
    });
    expect(view.blockingFailure).toBe(false);
    expect(reads.tokenCatalog).toEqual({ network: "ethereum", category: null });
  });

  it("clears the yield's form as the user chooses another token", () => {
    const earn = earnReads();
    // Unpriced, the larger ETH balance leads.
    const unpriced = api({ prices: {} });
    expect(earn.resolve(unpriced).view.selection.yield?.id).toBe(firstYield.id);

    earn.change((entry, shown) => setAmount(entry, shown, "1.25"));
    earn.change((entry, shown) => selectToken(entry, shown, tokenString(usdc)));
    const { view } = earn.resolve(unpriced);

    expect(view.form).toMatchObject({ stakeAmount: "", useMaxAmount: false });
    expect(selected(view)).toEqual({ token: "USDC", yieldId: secondYield.id });
  });

  describe("host token keys use network and address", () => {
    const usdcVault = yieldApiYieldFixture({
      id: "ethereum-usdc-vault",
      token: { ...yieldApiYieldDtoFixture().token, ...usdc },
    });
    const withVault = api({
      catalog: catalogOf([firstYield, secondYield, usdcVault]),
      yields: [firstYield, secondYield, usdcVault],
    });

    it("preselects the token and yield a host prefers", () => {
      const { view } = earnReads({
        host: {
          preferredTokenYieldsPerNetwork: {
            ethereum: { [`ethereum-${usdcAddress}`]: usdcVault.id },
          },
        },
      }).resolve(withVault);

      expect(selected(view)).toEqual({ token: "USDC", yieldId: usdcVault.id });
    });

    it("preselects the initial token, whatever the address case", () => {
      const { view } = earnReads({
        href: deepLink(`token=ethereum-${usdcAddress}`),
      }).resolve(withVault);

      expect(view.selection.token?.token.symbol).toBe("USDC");
    });

    it("prefers the exact symbol case for a symbol and network reference", () => {
      // Symbols are not unique: Ethereum lists distinct `USDA` and `USDa` tokens.
      const usdaYield = (id: string, symbol: string, address: string) =>
        yieldApiYieldFixture({
          id,
          token: { ...yieldApiYieldDtoFixture().token, address, symbol },
        });
      const yields = [
        usdaYield(
          "ethereum-usda-vault",
          "USDA",
          "0x0000206329b97db379d5e1bf586bbdb969c63274"
        ),
        usdaYield(
          "ethereum-usda-lower-vault",
          "USDa",
          "0x8a60e489004ca22d775c5f2c657598278d17d9c2"
        ),
      ];

      const { view } = earnReads({
        href: deepLink("token=USDa&network=ethereum"),
      }).resolve({ catalog: catalogOf(yields), yields });

      expect(view.selection.token?.token.symbol).toBe("USDa");
    });
  });

  const closed = (id: string) =>
    yieldApiYieldFixture({
      id,
      rewardRate: usdcRate,
      status: { enter: false, exit: true },
      token: { ...yieldApiYieldDtoFixture().token, ...usdc },
    });
  const displayOnly = closed("ethereum-usdc-midas-mglobal-vault");

  it("lists display-only yields closed to deposits without defaulting to them", () => {
    const usdcYields = [
      displayOnly,
      closed("ethereum-usdc-closed-vault"),
      secondYield,
    ];

    const { view } = earnReads().resolve({
      catalog: catalogOf(usdcYields),
      yields: usdcYields,
      balances: [{ token: usdc, amount: "1" }],
    });

    expect(view.selection.yield?.id).toBe(secondYield.id);
    expect(view.resources.yields.items.map(({ id }) => id).sort()).toEqual(
      [displayOnly.id, secondYield.id].sort()
    );
  });

  it("keeps a shown yield through late display-only enrichment and takes the new directory's order", () => {
    const earn = earnReads();
    const balances = [{ token: usdc, amount: "5" }];
    const initial = catalogOf([secondYield]);
    earn.resolve({ balances, catalog: initial, yields: [secondYield] });
    earn.change((entry, shown) => setAmount(entry, shown, "2"));

    const catalog = catalogOf([secondYield, displayOnly]);
    // The original query stays resolved while the wider key loads or fails.
    const pending = earn.resolve({
      balances,
      catalog,
      yields: (ids) =>
        ids.includes(displayOnly.id)
          ? loading<ReadonlyArray<EarnYield>>()
          : [secondYield],
    });
    expect(pending.reads.tokenYields?.yieldIds).toEqual([
      secondYield.id,
      displayOnly.id,
    ]);
    expect(pending.view.loading.yields).toBe(false);
    expect(pending.view.selection.yield?.id).toBe(secondYield.id);

    const failure = AsyncResult.fail(unreachable("earn-yield-catalog"));
    const failed = earn.resolve({
      balances,
      catalog,
      yields: (ids) => (ids.includes(displayOnly.id) ? failure : [secondYield]),
    });
    expect(failed.view.blockingFailure).toBe(false);
    expect(failed.view.selection.yield?.id).toBe(secondYield.id);
    expect(failed.view.form.stakeAmount).toBe("2");

    const { view } = earn.resolve({
      balances,
      catalog,
      yields: [displayOnly, secondYield],
    });
    expect(view.resources.yields.items.map(({ id }) => id)).toEqual([
      displayOnly.id,
      secondYield.id,
    ]);
    expect(view.selection.yield?.id).toBe(secondYield.id);
    expect(view.form.stakeAmount).toBe("2");
    expect(
      earn.resolve({ balances, catalog: initial, yields: failure }).view
        .blockingFailure
    ).toBe(true);
  });

  it("does not hide directory failures for another token or unrelated catalog additions", () => {
    const yields = AsyncResult.fail(unreachable("earn-yield-catalog"));
    for (const catalog of [
      [{ token: eth, availableYields: [secondYield.id, displayOnly.id] }],
      catalogOf([secondYield, closed("ethereum-usdc-unrelated-vault")]),
    ]) {
      const earn = earnReads();
      earn.resolve({
        catalog: catalogOf([secondYield]),
        yields: [secondYield],
      });
      const { view } = earn.resolve({ catalog, yields });
      expect(view.blockingFailure).toBe(true);
      expect(view.selection.yield).toBeNull();
    }
  });

  describe("Yield Provider Order", () => {
    const usdcYield = (
      id: string,
      providerId: string,
      total: number,
      type: "lending" | "vault"
    ) =>
      yieldApiYieldFixture({
        id,
        mechanics: { ...yieldApiYieldDtoFixture().mechanics, type },
        providerId,
        rewardRate: { total },
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
    const makeYields = ([morpho, morphoLow] = [0.03, 0.02]) => [
      usdcYield("ethereum-usdc-upshift-vault", "upshift", 0.06, "vault"),
      usdcYield("ethereum-usdc-morpho-vault", "morpho", morpho, "vault"),
      usdcYield("ethereum-usdc-morpho-low-vault", "morpho", morphoLow, "vault"),
      usdcYield("ethereum-usdc-aave-lending", "aave", 0.05, "lending"),
    ];
    /** The DeFi yields Dashboard Earn lists and selects under `order`. */
    const yieldSelection = (
      order: Readonly<Record<string, ReadonlyArray<string>>>,
      yields: ReadonlyArray<EarnYield> = makeYields(),
      preferred: Readonly<Record<string, string>> = {}
    ) => {
      const { view } = earnReads({
        host: {
          layout: "dashboard",
          yieldCategoryOrder: ["defi", "stake", "rwa"],
          yieldProviderOrder: order,
          preferredTokenYieldsPerNetwork: { ethereum: preferred },
        },
      }).resolve({
        categoryCatalogs: { defi: catalogOf(yields), stake: [], rwa: [] },
        yields,
        balances: [{ token: usdc, amount: "1" }],
      });
      const { filtered } = earnYieldSelection({
        campaignYieldIds: new Set(),
        categoryGrouping: true,
        search: "",
        sort: "recommended",
        view,
      });
      return {
        listed: filtered.map(({ id }) => id),
        selected: view.selection.yield?.id,
      };
    };

    it("lists and selects ranked providers first, keeping type groups together", () => {
      expect(yieldSelection({ defi: ["morpho", "aave"] })).toEqual({
        listed: [
          "ethereum-usdc-morpho-vault",
          "ethereum-usdc-morpho-low-vault",
          "ethereum-usdc-upshift-vault",
          "ethereum-usdc-aave-lending",
        ],
        selected: "ethereum-usdc-morpho-vault",
      });
    });

    it("keeps the default order for a category without a ranking", () => {
      expect(yieldSelection({ stake: ["morpho"] })).toEqual({
        listed: [
          "ethereum-usdc-aave-lending",
          "ethereum-usdc-upshift-vault",
          "ethereum-usdc-morpho-vault",
          "ethereum-usdc-morpho-low-vault",
        ],
        selected: "ethereum-usdc-upshift-vault",
      });
    });

    it("defaults to the next ranked provider when the first has no reward rate", () => {
      expect(
        yieldSelection({ defi: ["morpho", "aave"] }, makeYields([0, 0]))
          .selected
      ).toBe("ethereum-usdc-aave-lending");
    });

    it("defaults to the best-ranked provider even in a later type group", () => {
      expect(
        yieldSelection({ defi: ["morpho", "aave"] }, [
          usdcYield("ethereum-usdc-morpho-lending", "morpho", 0, "lending"),
          usdcYield("ethereum-usdc-aave-lending", "aave", 0.05, "lending"),
          usdcYield("ethereum-usdc-morpho-vault", "morpho", 0.03, "vault"),
        ])
      ).toEqual({
        listed: [
          "ethereum-usdc-morpho-lending",
          "ethereum-usdc-aave-lending",
          "ethereum-usdc-morpho-vault",
        ],
        selected: "ethereum-usdc-morpho-vault",
      });
    });

    it("lets a host-preferred yield win over the ranking", () => {
      expect(
        yieldSelection({ defi: ["morpho", "aave"] }, makeYields(), {
          [hostTokenKey(usdc)]: "ethereum-usdc-aave-lending",
        }).selected
      ).toBe("ethereum-usdc-aave-lending");
    });
  });

  it("keeps the seed across remounts until the user's choice replaces it", () => {
    const earn = earnReads({
      href: deepLink(`network=ethereum&yieldId=${secondYield.id}`),
    });
    expect(earn.resolve(api()).view.selection.yield?.id).toBe(secondYield.id);
    earn.remount();
    expect(earn.resolve(api()).view.selection.yield?.id).toBe(secondYield.id);

    earn.change((entry, shown) => selectToken(entry, shown, tokenString(eth)));
    expect(earn.resolve(api()).view.selection.yield?.id).toBe(firstYield.id);
    earn.remount();
    expect(earn.resolve(api()).view.selection.yield?.id).toBe(firstYield.id);
  });

  it("continues the init params' seed across a remount while the yields load", () => {
    const seededYield = yieldApiYieldFixture({
      id: "ethereum-eth-route-seed",
      token: yieldApiYieldDtoFixture().token,
    });
    const seeded = (yields: FakeEarnApi["yields"]) => ({
      catalog: catalogOf([firstYield, seededYield]),
      yields,
      balances: [{ token: eth, amount: "1" }],
    });
    const earn = earnReads({
      href: deepLink(`network=ethereum&yieldId=${seededYield.id}`),
    });

    expect(earn.resolve(seeded(loading())).view.loading.yields).toBe(true);
    earn.remount();

    expect(
      earn.resolve(seeded([firstYield, seededYield])).view.selection.yield?.id
    ).toBe(seededYield.id);
  });

  describe("the user's own choice", () => {
    const linkToUsdc = deepLink(`network=ethereum&yieldId=${secondYield.id}`);
    /** ETH is worth far more than the USDC the link leads to. */
    const rich = api({
      eth: "500",
      usdc: "1000",
      prices: { ETH: 40, USDC: 1 },
    });
    const shown = (view: EarnSelectionView) => ({
      ...selected(view),
      amount: view.form.stakeAmount,
    });
    const typedUsdc = {
      token: "USDC",
      yieldId: secondYield.id,
      amount: "100",
    };
    const startedOver = { token: "ETH", yieldId: firstYield.id, amount: "" };

    it("keeps a deep link's token and yield under a typed amount when the page mounts again", () => {
      const earn = earnReads({ href: linkToUsdc });
      earn.resolve(rich);
      earn.change((entry, shown) => setAmount(entry, shown, "100"));
      expect(shown(earn.resolve(rich).view)).toEqual(typedUsdc);

      earn.remount();

      expect(shown(earn.resolve(rich).view)).toEqual(typedUsdc);
    });

    it("keeps the token and yield a provider was picked for when the page mounts again", () => {
      const earn = earnReads({ href: linkToUsdc });
      earn.resolve(rich);
      earn.change((entry, shown) =>
        selectProviderOption(entry, shown, ProviderOption.make("P2P"))
      );
      earn.remount();

      const { view } = earn.resolve(rich);
      expect(selected(view)).toEqual({
        token: "USDC",
        yieldId: secondYield.id,
      });
      expect(view.form.selectedProviderOption).toBe("P2P");
    });

    it("keeps a default's token once an amount is typed, whatever the balances do", () => {
      const usdcLeads = api({ eth: "1", usdc: "1000", prices: rich.prices });
      const earn = earnReads();
      earn.resolve(usdcLeads);
      earn.change((entry, shown) => setAmount(entry, shown, "100"));
      earn.remount();

      expect(shown(earn.resolve(rich).view)).toEqual(typedUsdc);
    });

    it("keeps the token and yield when the balance drops below the minimum after typing", () => {
      const minimumYield = yieldApiYieldFixture({
        id: "ethereum-usdc-minimum",
        mechanics: {
          ...yieldApiYieldDtoFixture().mechanics,
          arguments: {
            enter: {
              fields: [
                {
                  label: "Amount",
                  minimum: "50",
                  name: "amount",
                  type: "string",
                },
              ],
            },
            exit: { fields: [] },
          },
        },
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
      const holding = (usdcAmount: string) => ({
        catalog: catalogOf([firstYield, minimumYield]),
        yields: [firstYield, minimumYield],
        prices: { ETH: 1, USDC: 10 },
        balances: [
          { token: eth, amount: "90" },
          { token: usdc, amount: usdcAmount },
        ],
      });
      const earn = earnReads();
      earn.resolve(holding("100"));
      earn.change((entry, shown) => setAmount(entry, shown, "60"));

      const { view } = earn.resolve(holding("40"));

      expect(shown(view)).toEqual({
        token: "USDC",
        yieldId: minimumYield.id,
        amount: "60",
      });
    });

    describe("when the chosen yield leaves the Earn Catalog", () => {
      const other = yieldApiYieldFixture({
        id: "ethereum-usdc-other",
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
      const without = {
        ...rich,
        catalog: catalogOf([firstYield, other]),
        yields: [firstYield, other],
      };
      const typed = () => {
        const earn = earnReads({ href: linkToUsdc });
        earn.resolve(rich);
        earn.change((entry, shown) => setAmount(entry, shown, "100"));
        earn.resolve(rich);
        return earn;
      };

      it("clears the choice and the amount together, for good", () => {
        const earn = typed();
        expect(shown(earn.resolve(without).view)).toEqual(startedOver);
        // Listed again, it is an offer like any other.
        expect(shown(earn.resolve(rich).view)).toEqual(startedOver);
      });

      it("clears them when the token's directory no longer returns the yield", () => {
        const { view } = typed().resolve({
          ...rich,
          catalog: catalogOf([firstYield, secondYield, other]),
          yields: [firstYield, other],
        });
        expect(shown(view)).toEqual(startedOver);
      });

      it.each([
        { layout: "compact" as const, name: "a flat Earn" },
        { layout: "dashboard" as const, name: "a Yield Category" },
      ])(
        "never shows the amount on the token that replaces it, in $name",
        ({ layout }) => {
          const catalog = catalogOf([firstYield, secondYield]);
          const both = {
            ...rich,
            catalog,
            categoryCatalogs: { defi: catalog, stake: [], rwa: [] },
          };
          const earn = earnReads({
            host: { layout, yieldCategoryOrder: ["defi", "stake", "rwa"] },
            href: linkToUsdc,
          });
          earn.resolve(both);
          earn.change((entry, onScreen) => setAmount(entry, onScreen, "100"));
          earn.resolve(both);

          // USDC's directory is empty; ETH's own one still loads.
          const dropped = earn.resolve({
            ...both,
            yields: (ids) => {
              if (ids.includes(secondYield.id)) return [firstYield];
              return loading<ReadonlyArray<EarnYield>>();
            },
          });
          const settled = earn.resolve({ ...both, yields: [firstYield] });

          for (const view of [...dropped.views, ...settled.views]) {
            expect(view.form).toMatchObject({
              amountTouched: false,
              stakeAmount: "",
            });
            expect(shownEntry(view).submission._tag).not.toBe("StartYieldFlow");
          }
          expect(dropped.view.selection.token?.token.symbol).toBe("ETH");
          expect(shown(settled.view)).toEqual(startedOver);
        }
      );

      it.each([
        {
          name: "loads again",
          read: AsyncResult.success(without.catalog, { waiting: true }),
        },
        {
          name: "failed to load again",
          read: AsyncResult.failWithPrevious(
            unreachable("earn-token-catalog"),
            { previous: Option.some(AsyncResult.success(without.catalog)) }
          ),
        },
        {
          name: "failed",
          read: AsyncResult.fail(unreachable("earn-token-catalog")),
        },
      ])(
        "keeps them, off every other token, while the catalog $name",
        ({ read }) => {
          const earn = typed();
          const { view } = earn.resolve({ ...rich, catalog: read });
          expect(view.selection.token).toBeNull();

          expect(shown(earn.resolve(rich).view)).toEqual(typedUsdc);
        }
      );

      it("keeps them while the token's directory fails", () => {
        const earn = typed();
        const { view } = earn.resolve({
          ...rich,
          yields: AsyncResult.fail(unreachable("earn-yield-catalog")),
        });
        expect(view.selection.yield).toBeNull();

        expect(shown(earn.resolve(rich).view)).toEqual(typedUsdc);
      });
    });

    describe("when a wallet connects", () => {
      const other = connectedWallet({
        address: "0x2222222222222222222222222222222222222222",
      });
      const connecting = {
        ...disconnectedNormalizedWalletState,
        status: "connecting",
      } as const;
      const visitor = (href: string) => {
        const earn = earnReads({
          href,
          wallet: disconnectedNormalizedWalletState,
        });
        earn.resolve(rich);
        return earn;
      };

      it("keeps the visitor's choice and amount when its Network offers them", () => {
        const earn = visitor(linkToUsdc);
        earn.change((entry, shown) => setAmount(entry, shown, "100"));
        earn.connect(connecting);
        earn.resolve(rich);
        earn.connect(connectedWallet());

        expect(shown(earn.resolve(rich).view)).toEqual(typedUsdc);
      });

      it.each([
        { name: "token", catalog: catalogOf([firstYield]) },
        {
          name: "yield",
          catalog: [
            ...catalogOf([firstYield]),
            { token: usdc, availableYields: [] },
          ],
        },
      ])(
        "starts the entry over when its Network doesn't offer the $name",
        ({ catalog }) => {
          const earn = visitor(linkToUsdc);
          earn.change((entry, shown) => setAmount(entry, shown, "100"));
          earn.connect(connectedWallet());

          expect(shown(earn.resolve({ ...rich, catalog }).view)).toEqual(
            startedOver
          );
        }
      );

      it("keeps a deep link nothing was entered for", () => {
        const earn = visitor(linkToUsdc);
        earn.connect(connecting);
        earn.resolve(rich);
        earn.connect(connectedWallet());

        expect(shown(earn.resolve(rich).view)).toEqual({
          ...typedUsdc,
          amount: "",
        });
      });

      describe("a deep link the wallet's Network doesn't offer", () => {
        // ETH leads by value, but its only yield needs identity verification.
        const gatedEth = yieldApiYieldFixture({
          mechanics: {
            ...yieldApiYieldDtoFixture().mechanics,
            requirements: { kycRequired: true },
          },
        });
        const other = yieldApiYieldFixture({
          id: "ethereum-usdc-other",
          token: { ...yieldApiYieldDtoFixture().token, ...usdc },
        });
        const dai = yieldApiYieldFixture({
          id: "ethereum-dai-lending",
          token: {
            ...yieldApiYieldDtoFixture().token,
            address: "0x6b175474e89094c44da98b954eedeac495271d0f",
            symbol: "DAI",
          },
        });
        const everywhere = [gatedEth, other, dai];
        const onNetwork = [gatedEth, other];
        const offering = (yields: ReadonlyArray<EarnYield>) => ({
          ...rich,
          catalog: catalogOf(yields),
          yields,
        });
        const linked = (query: string) => {
          const earn = earnReads({
            href: deepLink(`network=ethereum&${query}`),
            wallet: disconnectedNormalizedWalletState,
          });
          const { view } = earn.resolve(offering(everywhere));
          expect(selected(view)).toEqual({ token: "DAI", yieldId: dai.id });
          earn.connect(connectedWallet());
          return earn;
        };
        const links = [
          { name: "yield", query: `yieldId=${dai.id}` },
          { name: "token", query: `token=ethereum-${dai.token.address}` },
        ];

        it.each(links)(
          "drops its $name, so the default moves to a yield in reach",
          ({ query }) => {
            const { view } = linked(query).resolve(offering(onNetwork));
            expect(selected(view)).toEqual({
              token: "USDC",
              yieldId: other.id,
            });
          }
        );

        it.each(links)(
          "keeps its $name while the catalog loads or fails",
          ({ query }) => {
            const earn = linked(query);
            const { catalog } = offering(onNetwork);
            const previous = Option.some(AsyncResult.success(catalog));
            for (const read of [
              loading<never>(),
              AsyncResult.success(catalog, { waiting: true }),
              AsyncResult.fail(unreachable("earn-token-catalog")),
              AsyncResult.failWithPrevious(unreachable("earn-token-catalog"), {
                previous,
              }),
            ]) {
              earn.resolve({ ...offering(onNetwork), catalog: read });
            }

            const { view } = earn.resolve(offering(everywhere));
            expect(selected(view)).toEqual({ token: "DAI", yieldId: dai.id });
          }
        );

        it("keeps a token it names along with a yield that is gone", () => {
          const earn = linked(
            `token=ethereum-${usdcAddress}&yieldId=${dai.id}`
          );
          const { view } = earn.resolve(offering(onNetwork));
          expect(view.selection.token?.token.symbol).toBe("USDC");
          earn.remount();
          expect(
            earn.resolve(offering(everywhere)).view.selection.token?.token
              .symbol
          ).toBe("USDC");
        });

        describe("while the wallet is asked to switch to it", () => {
          const elsewhere = {
            ...connectedWallet(),
            network: "optimism" as const,
          };

          it("waits for the switch", () => {
            const earn = earnReads({
              href: deepLink(`yieldId=${dai.id}`),
              wallet: elsewhere,
            });
            // The wallet's own Network lacks the yield.
            const { view } = earn.resolve(offering(onNetwork));
            expect(selected(view).yieldId).toBe(other.id);

            earn.connect(connectedWallet());
            expect(selected(earn.resolve(offering(everywhere)).view)).toEqual({
              token: "DAI",
              yieldId: dai.id,
            });
          });

          it("gives way to what the user chose meanwhile", () => {
            const earn = earnReads({
              href: deepLink(`yieldId=${dai.id}`),
              wallet: elsewhere,
            });
            earn.resolve(offering(onNetwork));
            earn.change((entry, shown) => setAmount(entry, shown, "100"));

            earn.connect(connectedWallet());
            expect(
              selected(earn.resolve(offering(everywhere)).view).yieldId
            ).not.toBe(dai.id);
          });
        });

        it("drops a yield only once every Yield Category settled without it", () => {
          const earn = earnReads({
            host: {
              layout: "dashboard",
              yieldCategoryOrder: ["defi", "stake", "rwa"],
            },
            href: deepLink(`yieldId=${dai.id}`),
            wallet: disconnectedNormalizedWalletState,
          });
          const grouped = (
            rwa: NonNullable<
              NonNullable<FakeEarnApi["categoryCatalogs"]>["rwa"]
            >
          ) => ({
            ...rich,
            categoryCatalogs: {
              defi: catalogOf([other]),
              stake: catalogOf([gatedEth]),
              rwa,
            },
            yields: everywhere,
          });
          earn.resolve(grouped(catalogOf([dai])));
          earn.connect(connectedWallet());
          earn.resolve(
            grouped(AsyncResult.fail(unreachable("earn-token-catalog")))
          );
          expect(
            earn.resolve(grouped(catalogOf([dai]))).view.selection.yield?.id
          ).toBe(dai.id);

          earn.resolve(grouped([]));
          expect(
            earn.resolve(grouped(catalogOf([dai]))).view.selection.yield?.id
          ).toBe(other.id);
        });
      });

      it("starts over from one wallet to another", () => {
        const earn = earnReads({ href: linkToUsdc });
        earn.resolve(rich);
        earn.change((entry, shown) => setAmount(entry, shown, "100"));
        earn.connect(other);

        expect(shown(earn.resolve(rich).view)).toEqual(startedOver);
      });

      it("never hands a disconnected wallet's values to the next one", () => {
        const earn = earnReads({ href: linkToUsdc });
        earn.resolve(rich);
        earn.change((entry, shown) => setAmount(entry, shown, "100"));
        earn.connect(disconnectedNormalizedWalletState);
        earn.resolve(rich);
        earn.connect(connecting);
        earn.connect(other);

        expect(shown(earn.resolve(rich).view)).toEqual(startedOver);
      });
    });

    it("clears the amount a started workflow spends and keeps the choice", () => {
      const earn = earnReads({ href: linkToUsdc });
      earn.resolve(rich);
      earn.change((entry, shown) => setAmount(entry, shown, "100"));
      const { address, network } = connectedWallet();
      earn.change((entry) =>
        clearEarnAmountsOnWorkflowStart(entry, { address, network })
      );
      earn.remount();

      expect(shown(earn.resolve(rich).view)).toEqual({
        ...typedUsdc,
        amount: "",
      });
    });

    it("keeps the yield that shows once an amount was typed for a chosen token", () => {
      const other = yieldApiYieldFixture({
        id: "ethereum-usdc-other",
        rewardRate: usdcRate,
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
      const listing = (...yields: ReadonlyArray<EarnYield>) => ({
        ...rich,
        catalog: catalogOf([firstYield, secondYield, other]),
        yields,
      });
      const both = listing(firstYield, secondYield, other);
      const earn = earnReads();
      earn.resolve(both);
      earn.change((entry, onScreen) =>
        selectToken(entry, onScreen, tokenString(usdc))
      );
      earn.resolve({ ...both, yields: loading() });
      earn.change((entry, onScreen) => setAmount(entry, onScreen, "100"));
      expect(shown(earn.resolve(both).view)).toEqual(typedUsdc);

      // Another yield now leads the directory.
      const { view } = earn.resolve(listing(firstYield, other, secondYield));
      expect(shown(view)).toEqual(typedUsdc);
    });

    it("keeps the chosen yield while an amount is typed before it loads again", () => {
      const other = yieldApiYieldFixture({
        id: "ethereum-usdc-other",
        rewardRate: usdcRate,
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
      const yields = [firstYield, other, secondYield];
      const both = { ...rich, catalog: catalogOf(yields), yields };
      const earn = earnReads({ href: linkToUsdc });
      earn.resolve(both);
      earn.change((entry, onScreen) => setAmount(entry, onScreen, "1"));
      earn.remount();
      earn.resolve({ ...both, yields: loading() });
      earn.change((entry, onScreen) => setAmount(entry, onScreen, "100"));

      expect(shown(earn.resolve(both).view)).toEqual(typedUsdc);
    });

    it("keeps a display-only yield chosen before the wider directory listing it loads", () => {
      const balances = [{ token: usdc, amount: "1000" }];
      const earn = earnReads();
      earn.resolve({
        balances,
        catalog: catalogOf([secondYield]),
        yields: [secondYield],
      });
      const wider = {
        balances,
        catalog: catalogOf([secondYield, displayOnly]),
        yields: (ids: ReadonlyArray<string>) =>
          ids.includes(displayOnly.id)
            ? loading<ReadonlyArray<EarnYield>>()
            : [secondYield],
      };
      earn.resolve(wider);
      earn.change((entry, onScreen) =>
        selectCatalogYield(entry, onScreen, {
          category: null,
          tokenKey: tokenString(usdc),
          yieldId: displayOnly.id,
        })
      );
      const { view } = earn.resolve(wider);
      expect(view.selection.yield).toBeNull();
      expect(view.loading.yields).toBe(true);

      expect(
        earn.resolve({ ...wider, yields: [secondYield, displayOnly] }).view
          .selection.yield?.id
      ).toBe(displayOnly.id);
    });

    it("records the yield shown when the user acts while a wider directory loads", () => {
      const leading = yieldApiYieldFixture({
        id: "ethereum-usdc-leading",
        rewardRate: usdcRate,
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
      const balances = [{ token: usdc, amount: "1000" }];
      const earn = earnReads();
      earn.resolve({
        balances,
        catalog: catalogOf([secondYield]),
        yields: [secondYield],
      });
      earn.resolve({
        balances,
        catalog: catalogOf([secondYield, displayOnly]),
        yields: (ids) =>
          ids.includes(displayOnly.id)
            ? loading<ReadonlyArray<EarnYield>>()
            : [secondYield],
      });
      earn.change((entry, onScreen) => setAmount(entry, onScreen, "100"));
      earn.remount();

      const wider = [leading, secondYield, displayOnly];
      const { view } = earn.resolve({
        balances,
        catalog: catalogOf(wider),
        yields: wider,
      });
      expect(shown(view)).toEqual(typedUsdc);
    });

    describe("a chosen display-only yield", () => {
      const listed = {
        ...rich,
        offers: catalogOf([displayOnly]),
        yields: [firstYield, secondYield, displayOnly],
      };
      const offline = AsyncResult.fail(unreachable("earn-token-catalog"));
      const chosen = () => {
        const earn = earnReads();
        earn.resolve(listed);
        earn.change((entry, onScreen) =>
          selectCatalogYield(entry, onScreen, {
            category: null,
            tokenKey: tokenString(usdc),
            yieldId: displayOnly.id,
          })
        );
        expect(earn.resolve(listed).view.selection.yield?.id).toBe(
          displayOnly.id
        );
        earn.remount();
        return earn;
      };

      it.each([
        { name: "load", offers: loading<never>(), blockingFailure: false },
        { name: "failed", offers: offline, blockingFailure: true },
      ])(
        "stays chosen while the offers listing it $name",
        ({ offers, blockingFailure }) => {
          const earn = chosen();
          const { view } = earn.resolve({ ...listed, offers });
          expect(view.selection.token).toBeNull();
          expect(view.blockingFailure).toBe(blockingFailure);

          expect(earn.resolve(listed).view.selection.yield?.id).toBe(
            displayOnly.id
          );
        }
      );

      it("lets an enterable yield leave whatever the offers do", () => {
        const earn = earnReads({ href: linkToUsdc });
        earn.resolve(rich);
        earn.change((entry, onScreen) => setAmount(entry, onScreen, "100"));

        const { view } = earn.resolve({
          ...rich,
          catalog: catalogOf([firstYield]),
          offers: offline,
        });
        expect(shown(view)).toEqual(startedOver);
      });
    });

    describe("in a Yield Category", () => {
      const catalogs = {
        defi: catalogOf([secondYield]),
        stake: catalogOf([firstYield]),
        rwa: [],
      };
      const typedStake = () => {
        const earn = earnReads({
          host: {
            layout: "dashboard",
            yieldCategoryOrder: ["defi", "stake", "rwa"],
          },
          href: deepLink(`yieldId=${firstYield.id}`),
        });
        earn.resolve({ ...rich, categoryCatalogs: catalogs });
        earn.change((entry, onScreen) => setAmount(entry, onScreen, "1"));
        return earn;
      };

      it("never moves the amount to another category while its own fails", () => {
        const earn = typedStake();
        const failed = earn.resolve({
          ...rich,
          categoryCatalogs: {
            ...catalogs,
            stake: AsyncResult.fail(unreachable("earn-token-catalog")),
          },
        });
        expect(failed.view.blockingFailure).toBe(true);
        expect(failed.view.selection.token).toBeNull();
        expect(failed.tabs).toEqual({
          available: ["defi"],
          empty: false,
          selected: "stake",
        });

        expect(
          shown(earn.resolve({ ...rich, categoryCatalogs: catalogs }).view)
        ).toEqual({ token: "ETH", yieldId: firstYield.id, amount: "1" });
      });

      it("starts over, tabs included, once its category no longer lists the yield", () => {
        const { tabs, view } = typedStake().resolve({
          ...rich,
          categoryCatalogs: { ...catalogs, stake: [] },
        });
        expect(shown(view)).toEqual({
          token: "USDC",
          yieldId: secondYield.id,
          amount: "",
        });
        expect(tabs).toEqual({
          available: ["defi"],
          empty: false,
          selected: "defi",
        });
      });

      it("keeps a deep link when the user opens the category it already shows", () => {
        const secondStake = yieldApiYieldFixture({ id: "ethereum-eth-second" });
        const grouped = {
          ...rich,
          categoryCatalogs: {
            ...catalogs,
            stake: catalogOf([firstYield, secondStake]),
          },
          yields: [firstYield, secondStake, secondYield],
        };
        const earn = earnReads({
          host: {
            layout: "dashboard",
            yieldCategoryOrder: ["defi", "stake", "rwa"],
          },
          href: deepLink(`yieldId=${secondStake.id}`),
        });
        earn.resolve(grouped);
        earn.change((entry, onScreen) =>
          selectCategory(entry, onScreen, "stake")
        );

        expect(earn.resolve(grouped).view.selection.yield?.id).toBe(
          secondStake.id
        );
      });

      it("keeps the tabs while a wallet connects", () => {
        const earn = typedStake();
        const grouped = { ...rich, categoryCatalogs: catalogs };
        earn.resolve(grouped);
        earn.connect({
          ...disconnectedNormalizedWalletState,
          status: "connecting",
        });
        expect(earn.resolve(grouped).tabs).toEqual({
          available: ["defi", "stake"],
          empty: false,
          selected: "stake",
        });
      });
    });

    it("keeps the category tab a deep link opened once an amount is typed", () => {
      const grouped = {
        ...rich,
        categoryCatalogs: {
          defi: catalogOf([secondYield]),
          stake: catalogOf([firstYield]),
          rwa: [],
        },
      };
      const earn = earnReads({
        host: {
          layout: "dashboard",
          yieldCategoryOrder: ["defi", "stake", "rwa"],
        },
        href: deepLink(`yieldId=${firstYield.id}`),
      });
      expect(earn.resolve(grouped).tabs.selected).toBe("stake");

      earn.change((entry, shown) => setAmount(entry, shown, "1"));

      const { tabs, view } = earn.resolve(grouped);
      expect(tabs).toEqual({
        available: ["defi", "stake"],
        empty: false,
        selected: "stake",
      });
      expect(view.selection.category).toBe("stake");
    });
  });

  it("submits and prices a confidential token whose balance the API cannot read", () => {
    const confidentialYield = confidentialYieldFixture();
    const cUsdc = confidentialYield.inputTokens[0]!;
    const sepoliaWallet = {
      ...connectedWallet(),
      network: "ethereum-sepolia",
    } as const;
    const earn = earnReads({ wallet: sepoliaWallet });
    const confidential = {
      catalog: [{ token: cUsdc, availableYields: [confidentialYield.id] }],
      yields: [confidentialYield],
    };
    expect(earn.resolve(confidential).view.selection.yield?.id).toBe(
      confidentialYield.id
    );

    earn.change((entry, shown) => setAmount(entry, shown, "5"));
    const { view } = earn.resolve(confidential);

    const entry = shownEntry(view, {
      prices: pricesOf({ USDC: 1 }, [cUsdc, confidentialYield.token]),
      wallet: sepoliaWallet,
    });
    expect(entry.submission._tag).toBe("StartYieldFlow");
    expect(entry.priceUsd?.toFixed()).toBe("5");
  });

  it("fills the balance of a yield that takes all of it", () => {
    const base = yieldApiYieldDtoFixture();
    const forceMaxYield = yieldApiYieldFixture({
      mechanics: {
        ...base.mechanics,
        arguments: {
          ...base.mechanics.arguments,
          enter: {
            fields: [
              {
                label: "Amount",
                maximum: "-1",
                minimum: "-1",
                name: "amount",
                required: true,
                type: "string",
              },
            ],
          },
        },
      },
    });

    const { view } = earnReads().resolve({
      catalog: catalogOf([forceMaxYield]),
      yields: [forceMaxYield],
      balances: [{ token: eth, amount: "10" }],
    });

    expect(shownEntry(view).submission).toMatchObject({
      _tag: "StartYieldFlow",
      intake: { request: { arguments: { amount: "10", useMaxAmount: true } } },
    });
  });

  it("neither ranks nor defaults to a dust balance", () => {
    const { view } = earnReads().resolve(
      api({ eth: "0.000000000000000001", usdc: "5" })
    );

    expect(view.selection.token?.token.symbol).toBe("USDC");
    expect(
      tokenList(view).map(({ amount, symbol }) => [symbol, amount])
    ).toEqual([
      ["USDC", "5"],
      ["ETH", "0.000000000000000001"],
    ]);
  });

  it("judges a priced balance under a cent as dust when defaulting too", () => {
    const { view } = earnReads().resolve(api({ eth: "0", usdc: "0.005" }));

    expect(view.selection.token?.token.symbol).toBe("ETH");
  });

  it("reports a zero balance for a token missing from a successful scan", () => {
    const { view } = earnReads().resolve(
      api({ balances: [{ token: usdc, amount: "5" }] })
    );

    expect(tokenList(view)).toEqual([
      { amount: "5", source: "balance", symbol: "USDC" },
      { amount: "0", source: "balance", symbol: "ETH" },
    ]);
  });

  describe("the entry's available amount", () => {
    const availableOnEth = (balances: FakeEarnApi["balances"]) => {
      const earn = earnReads();
      earn.resolve(api({ balances }));
      earn.change((entry, shown) =>
        selectToken(entry, shown, tokenString(eth))
      );
      const { view } = earn.resolve(api({ balances }));
      expect(view.selection.token?.token).toEqual(eth);
      return shownEntry(view);
    };

    it("shows a zero amount when the scan succeeded without the token", () => {
      const available = availableOnEth([{ token: usdc, amount: "5" }]);

      expect(available.availableAmount?.toString(10)).toBe("0");
      expect(available.symbol).toBe("ETH");
    });

    it("hides the available amount when the scan failed", () => {
      expect(
        availableOnEth(AsyncResult.fail(unreachable("token-balances-scan")))
          .availableAmount
      ).toBeNull();
    });
  });

  describe("provider options", () => {
    const providerOptionsYield = (
      options: ReadonlyArray<string>,
      required: boolean
    ) => {
      const base = yieldApiYieldDtoFixture();
      return yieldApiYieldFixture({
        mechanics: {
          ...base.mechanics,
          arguments: {
            ...base.mechanics.arguments,
            enter: {
              fields: [
                {
                  label: "Provider",
                  name: "providerId",
                  options: [...options],
                  required,
                  type: "string",
                },
              ],
            },
          },
        },
      });
    };
    const offering = (yieldDto: EarnYield) => ({
      catalog: catalogOf([yieldDto]),
      yields: [yieldDto],
      balances: [{ token: eth, amount: "10" }],
      providers: AsyncResult.success(
        new Map([
          [
            ProviderId.make("P2P"),
            yieldApiProviderFixture({ id: "P2P", name: "P2P.org" }),
          ],
        ])
      ),
    });

    it("defaults a single required option", () => {
      const { view } = earnReads().resolve(
        offering(providerOptionsYield(["P2P"], true))
      );

      expect(shownEntry(view).selectedProviderOption).toBe("P2P");
    });

    it("leaves optional options to the user's choice", () => {
      const earn = earnReads();
      const options = offering(
        providerOptionsYield(["unlisted-operator", "P2P"], false)
      );
      expect(
        shownEntry(earn.resolve(options).view).selectedProviderOption
      ).toBeNull();

      earn.change((entry, shown) =>
        selectProviderOption(
          entry,
          shown,
          ProviderOption.make("unlisted-operator")
        )
      );

      expect(
        shownEntry(earn.resolve(options).view).selectedProviderOption
      ).toBe("unlisted-operator");
    });
  });

  describe("default selection", () => {
    const usdcYield = (
      id: string,
      {
        kycRequired = false,
        minimum,
      }: { readonly kycRequired?: boolean; readonly minimum?: string } = {}
    ) =>
      yieldApiYieldFixture({
        id,
        mechanics: {
          ...yieldApiYieldDtoFixture().mechanics,
          arguments: {
            enter: {
              fields:
                minimum === undefined
                  ? []
                  : [
                      {
                        label: "Amount",
                        minimum,
                        name: "amount",
                        type: "string",
                      },
                    ],
            },
            exit: { fields: [] },
          },
          requirements: { kycRequired },
        },
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
    const kycYield = usdcYield("ethereum-usdc-kyc-fund", { kycRequired: true });
    const largeMinimumYield = usdcYield("ethereum-usdc-large-minimum", {
      minimum: "50000",
    });
    /** ETH's staking and `usdcYields`, with the wallet holding `amounts`. */
    const holding = (
      usdcYields: ReadonlyArray<EarnYield>,
      amounts: { readonly eth: string; readonly usdc: string },
      rest: FakeEarnApi = {}
    ) =>
      api({
        ...amounts,
        catalog: [
          { token: eth, availableYields: [firstYield.id] },
          { token: usdc, availableYields: usdcYields.map(({ id }) => id) },
        ],
        yields: [firstYield, ...usdcYields],
        ...rest,
      });
    const priced = { prices: { ETH: 3000, USDC: 1 } };

    it("starts with no amount, whatever the yield's minimum", () => {
      const { view } = earnReads().resolve(
        holding([largeMinimumYield], { eth: "0", usdc: "100000" })
      );

      expect(selected(view)).toEqual({
        token: "USDC",
        yieldId: largeMinimumYield.id,
      });
      expect(view.form.stakeAmount).toBe("");
      expect(shownEntry(view).cta).toMatchObject({
        _tag: "Submit",
        disabled: true,
      });
    });

    it.each([
      { eth: "1", expected: "ETH", name: "ETH worth more" },
      { eth: "0.01", expected: "USDC", name: "USDC worth more" },
    ])(
      "defaults to the token held the most of by value, with $name",
      ({ eth: ethAmount, expected }) => {
        const { view } = earnReads().resolve(
          api({ eth: ethAmount, usdc: "100", ...priced })
        );

        expect(view.selection.token?.token.symbol).toBe(expected);
        expect(view.resources.tokenOptions.items[0]?.token.symbol).toBe(
          expected
        );
      }
    );

    describe("once the funded tokens change", () => {
      const ethOnly = api({ eth: "0.01", usdc: "0", ...priced });
      const mostlyUsdc = api({ eth: "0.01", usdc: "100", ...priced });
      const tokensShown = (views: ReadonlyArray<EarnSelectionView>) =>
        views.flatMap(({ selection }) => selection.token?.token.symbol ?? []);

      it("ranks another wallet's by their own prices from the start", () => {
        const earn = earnReads();
        expect(earn.resolve(ethOnly).view.selection.token?.token.symbol).toBe(
          "ETH"
        );
        earn.connect(
          connectedWallet({
            address: "0x2222222222222222222222222222222222222222",
          })
        );

        const { views } = earn.resolve(mostlyUsdc);

        expect([...new Set(tokensShown(views))]).toEqual(["USDC"]);
      });

      it("keeps the same wallet's token on screen while the prices load", () => {
        const earn = earnReads();
        earn.resolve(ethOnly);

        const { views } = earn.resolve(mostlyUsdc);

        expect(tokensShown(views)).toEqual(views.map(() => "ETH"));
      });
    });

    it("skips a KYC-gated yield and a minimum above the balance", () => {
      const { view } = earnReads().resolve(
        holding([kycYield, largeMinimumYield, secondYield], {
          eth: "0",
          usdc: "100",
        })
      );

      expect(selected(view)).toEqual({
        token: "USDC",
        yieldId: secondYield.id,
      });
    });

    it("moves to the next funded token when the largest has no yield the user can reach", () => {
      const { view } = earnReads().resolve(
        holding(
          [kycYield, largeMinimumYield],
          { eth: "0.01", usdc: "100" },
          priced
        )
      );

      expect(selected(view)).toEqual({ token: "ETH", yieldId: firstYield.id });
    });

    it("keeps a gated yield when no funded token has another", () => {
      const { view } = earnReads().resolve(
        holding([kycYield], { eth: "0", usdc: "100" }, { yields: [kycYield] })
      );

      expect(selected(view)).toEqual({ token: "USDC", yieldId: kycYield.id });
    });

    it("never opens on a KYC-gated yield without a wallet when another is open", () => {
      const usdcYields = [kycYield, secondYield];
      const { view } = earnReads({
        wallet: disconnectedNormalizedWalletState,
      }).resolve({ catalog: catalogOf(usdcYields), yields: usdcYields });

      expect(selected(view)).toEqual({
        token: "USDC",
        yieldId: secondYield.id,
      });
    });

    it.each([
      { name: "a KYC-gated yield", seeded: kycYield },
      {
        name: "a yield whose minimum is above the balance",
        seeded: largeMinimumYield,
      },
    ])(
      "keeps a deep-linked $name once the user enters an amount",
      ({ seeded }) => {
        const earn = earnReads({
          href: deepLink(`network=ethereum&yieldId=${seeded.id}`),
        });
        const linked = holding([seeded], { eth: "1", usdc: "100" }, priced);
        expect(selected(earn.resolve(linked).view)).toEqual({
          token: "USDC",
          yieldId: seeded.id,
        });

        // Entering an amount ends initialization; the deep link still holds.
        earn.change((entry, shown) => setAmount(entry, shown, "5"));
        const { view } = earn.resolve(linked);

        expect({
          ...selected(view),
          stakeAmount: view.form.stakeAmount,
        }).toEqual({ token: "USDC", yieldId: seeded.id, stakeAmount: "5" });
      }
    );

    describe("a yield whose subsequent minimum fits and first one doesn't", () => {
      const holderYield = yieldApiYieldFixture({
        id: "ethereum-usdc-holder",
        mechanics: {
          ...yieldApiYieldDtoFixture().mechanics,
          entryLimits: {
            maximum: null,
            minimum: "50000",
            subsequentMinimum: "1",
          },
        },
        token: { ...yieldApiYieldDtoFixture().token, ...usdc },
      });
      const position = positionIn(holderYield.id, usdc, "10");
      const onHolderYield = { token: "USDC", yieldId: holderYield.id };

      it.each<{
        name: string;
        rest: FakeEarnApi;
        expected: ReturnType<typeof selected>;
      }>([
        {
          name: "keeps the largest token for its holder",
          rest: { positions: [position] },
          expected: onHolderYield,
        },
        {
          name: "keeps it when the API couldn't check the yield and it was held before",
          rest: { unchecked: { kept: [position] } },
          expected: onHolderYield,
        },
        {
          name: "keeps it when the API couldn't check the yield and nothing is known of it",
          rest: { unchecked: { unseen: [holderYield.id] } },
          expected: onHolderYield,
        },
        {
          name: "moves on for a wallet known not to hold it",
          rest: { unchecked: { unseen: [firstYield.id] } },
          expected: { token: "ETH", yieldId: firstYield.id },
        },
      ])("$name", ({ rest, expected }) => {
        const { view } = earnReads().resolve(
          holding(
            [holderYield],
            { eth: "0.01", usdc: "100" },
            { ...priced, ...rest }
          )
        );

        expect(selected(view)).toEqual(expected);
      });
    });

    it("opens without a wallet on the first token with a yield open to everyone", () => {
      const { view } = earnReads({
        wallet: disconnectedNormalizedWalletState,
      }).resolve({
        catalog: [
          { token: usdc, availableYields: [kycYield.id] },
          { token: eth, availableYields: [firstYield.id] },
        ],
        yields: [kycYield, firstYield],
      });

      expect(selected(view)).toEqual({ token: "ETH", yieldId: firstYield.id });
    });

    describe("without a wallet, for a host preferring tokens on two networks", () => {
      const avaxYield = yieldApiYieldFixture({
        id: "avalanche-avax-liquid-staking",
        token: {
          ...yieldApiYieldDtoFixture().token,
          name: "Avalanche",
          network: "avalanche-c",
          symbol: "AVAX",
        },
      });
      const avax = avaxYield.token;

      it.each([
        {
          name: "opens the first network's token, whatever the catalog's order",
          preferredAvaxYield: avaxYield.id,
          expected: { token: "AVAX", yieldId: avaxYield.id },
        },
        {
          name: "passes over a network whose preferred yield isn't listed",
          preferredAvaxYield: "avalanche-avax-unlisted",
          expected: { token: "ETH", yieldId: firstYield.id },
        },
      ])("$name", ({ expected, preferredAvaxYield }) => {
        const { view } = earnReads({
          host: {
            preferredTokenYieldsPerNetwork: {
              "avalanche-c": { [hostTokenKey(avax)]: preferredAvaxYield },
              ethereum: { [hostTokenKey(eth)]: firstYield.id },
            },
          },
          wallet: disconnectedNormalizedWalletState,
        }).resolve({
          catalog: catalogOf([secondYield, firstYield, avaxYield]),
          yields: [secondYield, firstYield, avaxYield],
        });

        expect(selected(view)).toEqual(expected);
      });
    });

    it("validates the amount from the first input on, even once cleared", () => {
      const earn = earnReads();
      expect(earn.resolve(api()).view.form.amountTouched).toBe(false);

      earn.change((entry, shown) => setAmount(entry, shown, "5"));
      earn.change((entry, shown) => setAmount(entry, shown, ""));

      expect(earn.resolve(api()).view.form).toMatchObject({
        amountTouched: true,
        stakeAmount: "",
      });
    });
  });

  describe("default Yield Category", () => {
    const rwaYield = yieldApiYieldFixture({
      id: "ethereum-usdc-rwa",
      token: { ...yieldApiYieldDtoFixture().token, ...usdc },
    });
    const catalogs = {
      defi: catalogOf([secondYield]),
      rwa: catalogOf([rwaYield]),
      stake: catalogOf([firstYield]),
    };
    const offline = AsyncResult.fail(unreachable("earn-token-catalog"));
    const grouped = (href?: string) =>
      earnReads({
        host: {
          layout: "dashboard",
          yieldCategoryOrder: ["defi", "stake", "rwa"],
        },
        ...(href === undefined ? {} : { href }),
      });
    /** What the tab bar and the Earn page show of the Yield Category. */
    const categoryView = (
      earn: EarnResolver,
      categoryCatalogs: FakeEarnApi["categoryCatalogs"]
    ) => {
      const { view } = earn.resolve({
        categoryCatalogs,
        yields: [firstYield, secondYield, rwaYield],
      });
      return {
        blockingFailure: view.blockingFailure,
        category: view.selection.category,
        empty: view.empty.categories,
        loading: view.loading.categories,
        tabs: view.availableCategories,
        yieldId: view.selection.yield?.id,
      };
    };
    const undecided = {
      blockingFailure: false,
      category: null,
      empty: false,
      loading: true,
      tabs: [],
      yieldId: undefined,
    };

    it("selects DeFi as soon as its catalog lists tokens, while the others load", () => {
      expect(categoryView(grouped(), { defi: catalogs.defi })).toMatchObject({
        category: "defi",
        yieldId: secondYield.id,
      });
    });

    it("waits for Stake when DeFi lists nothing, even once RWA lists tokens", () => {
      const earn = grouped();
      expect(categoryView(earn, { defi: [], rwa: catalogs.rwa })).toEqual(
        undecided
      );

      expect(
        categoryView(earn, {
          defi: [],
          rwa: catalogs.rwa,
          stake: catalogs.stake,
        })
      ).toMatchObject({
        blockingFailure: false,
        category: "stake",
        empty: false,
        loading: false,
        tabs: ["stake", "rwa"],
      });
    });

    it("waits for the catalog of the deep-linked yield", () => {
      const earn = grouped(deepLink(`yieldId=${rwaYield.id}`));
      expect(
        categoryView(earn, { defi: catalogs.defi, stake: catalogs.stake })
      ).toEqual(undecided);

      expect(categoryView(earn, catalogs)).toMatchObject({
        category: "rwa",
        yieldId: rwaYield.id,
      });
    });

    describe("when an earlier category lists other yields", () => {
      const ethLending = yieldApiYieldFixture({ id: "ethereum-eth-lending" });
      const opened = (earn: EarnResolver, defi: ReadonlyArray<EarnYield>) =>
        earn.resolve({
          categoryCatalogs: { ...catalogs, defi: catalogOf(defi) },
          yields: [firstYield, secondYield, rwaYield, ethLending],
        }).view.selection;

      it.each([
        { preference: firstYield.id, category: "stake" },
        // Any yield of the token will do.
        { preference: "*", category: "defi" },
      ] as const)(
        "opens $category for the host's preference of $preference",
        ({ preference, category }) => {
          const earn = earnReads({
            host: {
              layout: "dashboard",
              yieldCategoryOrder: ["defi", "stake", "rwa"],
              preferredTokenYieldsPerNetwork: {
                ethereum: { [hostTokenKey(eth)]: preference },
              },
            },
          });
          const selection = opened(earn, [ethLending]);

          expect(selection.category).toBe(category);
          expect(selection.yield?.id).toBe(
            category === "stake" ? firstYield.id : ethLending.id
          );
        }
      );

      it("opens the token whose preferred yield selected the category", () => {
        const earn = earnReads({
          host: {
            layout: "dashboard",
            yieldCategoryOrder: ["defi", "stake", "rwa"],
            preferredTokenYieldsPerNetwork: {
              ethereum: {
                [hostTokenKey(eth)]: firstYield.id,
                [hostTokenKey(usdc)]: secondYield.id,
              },
            },
          },
        });
        // DeFi lists both tokens, ETH first and worth more, but not the yield
        // the host prefers for ETH.
        const { selection } = earn.resolve({
          ...api({ prices: { ETH: 3000, USDC: 1 } }),
          categoryCatalogs: {
            ...catalogs,
            defi: catalogOf([ethLending, secondYield]),
          },
          yields: [firstYield, secondYield, rwaYield, ethLending],
        }).view;

        expect({
          category: selection.category,
          token: selection.token?.token.symbol,
          yieldId: selection.yield?.id,
        }).toEqual({
          category: "defi",
          token: "USDC",
          yieldId: secondYield.id,
        });
      });

      it("opens the category that lists the linked token", () => {
        const selection = opened(
          grouped(deepLink(`token=${hostTokenKey(eth)}`)),
          [secondYield]
        );

        expect(selection.category).toBe("stake");
        expect(selection.token?.token.symbol).toBe("ETH");
      });
    });

    it("skips a failed DeFi catalog for Stake while RWA loads", () => {
      expect(
        categoryView(grouped(), { defi: offline, stake: catalogs.stake })
      ).toMatchObject({
        blockingFailure: false,
        category: "stake",
        empty: false,
        loading: false,
        tabs: ["stake"],
      });
    });

    it("shows no categories only once every catalog answers empty", () => {
      const earn = grouped();
      expect(categoryView(earn, { defi: [], stake: [] })).toEqual(undecided);

      expect(categoryView(earn, { defi: [], stake: [], rwa: [] })).toEqual({
        ...undecided,
        empty: true,
        loading: false,
      });
    });

    it("fails only once every catalog answers without tokens and one failed", () => {
      const earn = grouped();
      expect(categoryView(earn, { defi: offline, stake: [] })).toEqual(
        undecided
      );

      expect(categoryView(earn, { defi: offline, stake: [], rwa: [] })).toEqual(
        {
          ...undecided,
          blockingFailure: true,
          loading: false,
        }
      );
    });

    it("shows tabs once the category is decided, adding one as each catalog lists tokens", () => {
      const earn = grouped();
      expect(categoryView(earn, { stake: catalogs.stake })).toMatchObject({
        category: null,
        tabs: [],
      });
      expect(
        categoryView(earn, { stake: catalogs.stake, defi: catalogs.defi })
      ).toMatchObject({ category: "defi", tabs: ["defi", "stake"] });
      expect(categoryView(earn, catalogs)).toMatchObject({
        category: "defi",
        tabs: ["defi", "stake", "rwa"],
      });
    });
  });
});
