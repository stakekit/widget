import { Array as EArray } from "effect";
import { HttpResponse, http } from "msw";
import { userEvent } from "vitest/browser";

import {
  yieldApiYieldDtoFixture,
  yieldRiskSummaryFixture,
} from "../fixtures/index.ts";
import type { TokenDto as LegacyTokenDto } from "../generated/legacy-api-types.ts";
import type { YieldDto } from "../generated/yield-api-types.ts";
import { legacyApiRoute, yieldApiRoute } from "../mocks/api-routes.ts";
import { mockDelay } from "../mocks/delay.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

const usdCoin = {
  network: "ethereum",
  symbol: "USDC",
  name: "USD Coin",
  decimals: 6,
  address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
} as const;
const displayOnlyId = "ethereum-usdc-midas-mglobal-vault";

const delayedOffers = (enterable: ReadonlyArray<YieldDto>) => {
  const requests: string[] = [];
  const offered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const handler = http.get(
    legacyApiRoute("/v1/tokens"),
    async ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (params.get("enter") === "true") {
        requests.push("enterable");
        return HttpResponse.json(
          enterable.map(({ token, id }) => ({ token, availableYields: [id] }))
        );
      }
      if (
        !params.has("enter") &&
        params.get("yieldTypes") === "real_world_asset"
      ) {
        requests.push("supplemental");
        offered.resolve();
        await release.promise;
        return HttpResponse.json([
          { token: usdCoin, availableYields: [displayOnlyId] },
        ]);
      }
      return HttpResponse.json([]);
    }
  );
  return {
    handler,
    offered: offered.promise,
    release: release.resolve,
    requests,
  };
};

describe("Select opportunity", () => {
  it("lets the user select an enterable token while display-only yields load and keeps their choice", async ({
    worker,
  }) => {
    const eth = yieldApiYieldDtoFixture();
    const usdt = yieldApiYieldDtoFixture({
      id: "ethereum-usdt-aave-lending",
      token: {
        network: "ethereum",
        symbol: "USDT",
        name: "Tether USD",
        decimals: 6,
        address: "0xdac17f958d2ee523a2206206994597c13d831ec7",
      },
      mechanics: { ...eth.mechanics, type: "lending" },
    });
    const enterable = [eth, usdt];
    const catalog = delayedOffers(enterable);
    worker.use(
      catalog.handler,
      http.get(yieldApiRoute("/v1/yields"), () =>
        HttpResponse.json({
          items: enterable,
          total: enterable.length,
          limit: enterable.length,
          offset: 0,
        })
      ),
      http.get(yieldApiRoute("/v1/yields/:yieldId"), ({ params }) =>
        HttpResponse.json(enterable.find(({ id }) => id === params.yieldId))
      )
    );

    const app = await mountWidget({ layout: "compact" });
    const token = app.getByTestId("select-token");
    const picker = app.getByTestId("select-modal__container");
    const usdc = picker.getByText("USDC", { exact: true });
    try {
      await catalog.offered;
      await expect
        .element(token.getByText("ETH", { exact: true }))
        .toBeVisible();
      await token.click();
      const choice = picker.getByText("USDT", { exact: true });
      await expect.element(choice).toBeVisible();
      await expect.element(usdc).not.toBeInTheDocument();
      await choice.click();
      await expect.element(token.getByText("USDT")).toBeVisible();
    } finally {
      catalog.release();
    }

    await token.click();
    await expect.element(usdc).toBeVisible();
    await userEvent.keyboard("[Escape]");
    await expect.element(picker).not.toBeInTheDocument();
    await expect.element(token.getByText("USDT")).toBeVisible();
    expect(catalog.requests.toSorted()).toEqual(["enterable", "supplemental"]);
    await app.unmount();
  });

  it("keeps the selected yield and entered amount usable when the same token's extra yield fails to load", async ({
    worker,
  }) => {
    const lending = yieldApiYieldDtoFixture({
      id: "ethereum-usdc-aave-lending",
      token: usdCoin,
      outputToken: {
        ...usdCoin,
        symbol: "aUSDC",
        name: "Aave USDC",
        address: "0x98c23e9d8f34fefb1b7bd6a91b7ff122f4e16f5c",
      },
      mechanics: { ...yieldApiYieldDtoFixture().mechanics, type: "lending" },
    });
    const catalog = delayedOffers([lending]);
    const rejected = Promise.withResolvers<void>();
    worker.use(
      catalog.handler,
      http.get(yieldApiRoute("/v1/yields"), ({ request }) => {
        const ids = new URL(request.url).searchParams
          .getAll("yieldIds")
          .flatMap((value) => value.split(","));
        if (ids.includes(displayOnlyId)) {
          // A 400 is terminal at both the transport and directory layers.
          rejected.resolve();
          return HttpResponse.json(
            { message: "Invalid yield" },
            { status: 400 }
          );
        }
        return HttpResponse.json({
          items: [lending],
          total: 1,
          limit: 1,
          offset: 0,
        });
      }),
      http.get(yieldApiRoute(`/v1/yields/${lending.id}`), () =>
        HttpResponse.json(lending)
      )
    );

    const app = await mountWidget({ layout: "compact" });
    const selected = app.getByTestId("select-opportunity").getByText("aUSDC");
    const amount = app.getByTestId("number-input");
    const connect = app.getByRole("button", { name: "Connect wallet" }).first();
    try {
      await catalog.offered;
      await expect.element(selected).toBeVisible();
      await expect.element(connect).toBeEnabled();
      await amount.click();
      await userEvent.keyboard("12");
      await expect.element(amount).toHaveValue("12");
    } finally {
      catalog.release();
    }

    await rejected.promise;
    await userEvent.keyboard("3");
    await expect.element(amount).toHaveValue("123");
    await expect.element(selected).toBeVisible();
    await connect.click();
    await expect.element(app.getByTestId("wallet-connect-list")).toBeVisible();
    await app.unmount();
  });

  it("Works as expected", async ({ worker }) => {
    window.history.pushState({}, "", "/");

    const token: LegacyTokenDto = {
      network: "ethereum",
      name: "Ethereum",
      symbol: "ETH",
      decimals: 18,
      coinGeckoId: "ethereum",
      logoURI: "https://assets.stakek.it/tokens/eth.svg",
    };
    const yieldIds = [
      "ethereum-eth-lido-staking",
      "ethereum-eth-stakewise-staking",
      "ethereum-eth-reth-staking",
    ] as const;

    const yieldApiYieldBase = yieldApiYieldDtoFixture();
    const getRewardToken = (integrationId: (typeof yieldIds)[number]) => {
      switch (integrationId) {
        case "ethereum-eth-reth-staking":
          return {
            ...token,
            address: "0xae78736cd615f374d3085123a210448e74fc6393",
            name: "Rocket Pool ETH",
            symbol: "rETH",
          };
        case "ethereum-eth-lido-staking":
          return {
            ...token,
            address: "0xae7ab96520de3a18e5e111b5eaab095312d7fe84",
            name: "Lido Staked ETH",
            symbol: "stETH",
          };
        default:
          return {
            ...token,
            address: "0x0000000000000000000000000000000000000001",
            name: "Banana ETH",
            symbol: "bananaETH",
          };
      }
    };
    const getYieldApiYield = (integrationId: (typeof yieldIds)[number]) => {
      const rewardToken = getRewardToken(integrationId);

      return yieldApiYieldDtoFixture({
        id: integrationId,
        network: token.network,
        providerId: "stakewise",
        token,
        tokens: [token],
        inputTokens: [token],
        outputToken: rewardToken,
        rewardRate: {
          ...yieldApiYieldBase.rewardRate,
          components: [
            {
              rate: yieldApiYieldBase.rewardRate.total,
              rateType: yieldApiYieldBase.rewardRate.rateType,
              token: rewardToken,
              yieldSource: "staking",
            },
          ],
        },
        status: {
          ...yieldApiYieldBase.status,
          enter: integrationId !== "ethereum-eth-stakewise-staking",
        },
        metadata: {
          ...yieldApiYieldBase.metadata,
          name: "Ethereum Staking",
        },
        mechanics: {
          ...yieldApiYieldBase.mechanics,
          type: "staking",
          gasFeeToken: token,
        },
        risk:
          integrationId === "ethereum-eth-reth-staking"
            ? yieldRiskSummaryFixture({ ratings: [] })
            : yieldRiskSummaryFixture({
                ratings: [
                  {
                    rating:
                      integrationId === "ethereum-eth-lido-staking"
                        ? "A-"
                        : "B-",
                    score:
                      integrationId === "ethereum-eth-lido-staking" ? 2 : 5,
                    source:
                      integrationId === "ethereum-eth-lido-staking"
                        ? "credora"
                        : "stakingRewards",
                  },
                ],
              }),
      });
    };

    worker.use(
      http.get(yieldApiRoute("/v1/networks"), async () => {
        await mockDelay();

        return HttpResponse.json([{ id: "ethereum" }, { id: "polkadot" }]);
      }),
      http.get(legacyApiRoute("/v1/tokens"), async () => {
        await mockDelay();
        return HttpResponse.json([
          {
            token,
            availableYields: [
              "ethereum-eth-lido-staking",
              "ethereum-eth-stakewise-staking",
              "ethereum-eth-reth-staking",
            ],
          },
        ]);
      }),
      http.get(yieldApiRoute("/v1/yields"), async () => {
        await mockDelay();

        const items = yieldIds.map((integrationId) =>
          getYieldApiYield(integrationId)
        );

        return HttpResponse.json({
          items,
          total: items.length,
          offset: 0,
          limit: items.length,
        });
      }),

      ...yieldIds.map((integrationId) =>
        http.get(yieldApiRoute(`/v1/yields/${integrationId}`), async () => {
          await mockDelay();
          return HttpResponse.json(getYieldApiYield(integrationId));
        })
      )
    );

    const app = await mountWidget();
    const clickOpportunity = async (id: (typeof yieldIds)[number]) => {
      const item = app
        .getByTestId("select-modal__container")
        .getByTestId(new RegExp(`^select-opportunity__item_${id}`));

      await expect.element(item).toBeInTheDocument();
      await expect.poll(() => item.elements()[0]).toBeTruthy();
      await userEvent.click(EArray.getUnsafe(item.elements(), 0));
    };

    await app.getByTestId("select-token").click();

    let selectContainer = app.getByTestId("select-modal__container");
    let searchInput = selectContainer.getByTestId("select-modal__search-input");

    await expect.element(searchInput).toBeInTheDocument();
    await userEvent.fill(
      EArray.getUnsafe(searchInput.elements(), 0),
      "missing token"
    );
    await expect
      .element(app.getByText("No tokens found").first())
      .toBeInTheDocument();

    // Escape clears the query first, then closes the sheet.
    await userEvent.keyboard("[Escape][Escape]");

    await app.getByTestId("select-opportunity").click();

    selectContainer = app.getByTestId("select-modal__container");

    await expect
      .element(selectContainer.getByTestId("select-modal__search-input"))
      .toBeInTheDocument();
    await expect
      .element(selectContainer.getByTestId("select-modal__title"))
      .toBeInTheDocument();

    searchInput = selectContainer.getByTestId("select-modal__search-input");
    await userEvent.fill(
      EArray.getUnsafe(searchInput.elements(), 0),
      "missing yield"
    );
    await expect
      .element(app.getByText("No yields found").first())
      .toBeInTheDocument();
    await userEvent.clear(EArray.getUnsafe(searchInput.elements(), 0));

    selectContainer = app.getByTestId("select-modal__container");

    await expect
      .element(
        selectContainer.getByTestId(
          /^select-opportunity__item_ethereum-eth-lido-staking/
        )
      )
      .toBeInTheDocument();

    // The risk badge shows its rater over it while the pointer rests on it.
    // Shown in an open popup of its own, not the sheet's.
    const raterShown = () =>
      app
        .getByText("Rated by Credora", { exact: true })
        .elements()
        .some((hint) => {
          const popup = hint.closest("[popover]");
          return (
            popup?.matches(":popover-open") === true &&
            popup.querySelector('[role="dialog"]') === null
          );
        });
    expect(raterShown()).toBe(false);
    const riskBadge = selectContainer
      .getByTestId(/^select-opportunity__item_ethereum-eth-lido-staking/)
      .getByText("Risk A-", { exact: true });
    await userEvent.hover(riskBadge);
    await expect.poll(raterShown).toBe(true);
    await userEvent.unhover(riskBadge);
    await expect.poll(raterShown).toBe(false);

    await expect
      .element(
        selectContainer.getByTestId(
          /^select-opportunity__item_ethereum-eth-reth-staking/
        )
      )
      .toBeInTheDocument();

    await expect
      .element(
        selectContainer.getByTestId(
          /^select-opportunity__item_ethereum-eth-stakewise-staking/
        )
      )
      .not.toBeInTheDocument();

    await clickOpportunity("ethereum-eth-reth-staking");

    await expect
      .element(app.getByText("You'll receive", { exact: false }).first())
      .toBeInTheDocument();
    await expect.element(app.getByText("rETH").first()).toBeInTheDocument();
    await expect
      .element(app.getByTestId("yield-risk-rating-summary"))
      .not.toBeInTheDocument();

    await expect.element(app.getByText("Connect wallet")).toBeInTheDocument();

    await app.getByTestId("select-opportunity").click();

    selectContainer = app.getByTestId("select-modal__container");

    await clickOpportunity("ethereum-eth-lido-staking");

    await expect
      .element(app.getByText("You'll receive", { exact: false }).first())
      .toBeInTheDocument();
    await expect.element(app.getByText("stETH").first()).toBeInTheDocument();
    await expect.element(app.getByText("Rated by Credora")).toBeInTheDocument();
    await expect
      .element(
        app.getByTestId("yield-risk-rating-summary__badge").getByText("A-")
      )
      .toBeInTheDocument();

    await app.unmount();
  });
});
