import { HttpResponse, http } from "msw";

import { yieldApiYieldDtoFixture } from "../../fixtures/index.ts";
import { legacyApiRoute, yieldApiRoute } from "../../mocks/api-routes.ts";
import type { WidgetConfigChanges } from "../support/contract.ts";
import { mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it } from "../support/test-extend.ts";

const provider = {
  signMessage: async () =>
    ({ type: "success", signature: "signature" }) as const,
  switchChain: async () => {},
  sendTransaction: async () => ({ type: "success", txHash: "hash" }) as const,
};

const config = (currentChain: 42161 | 137) =>
  ({
    layout: "dashboard",
    externalProviders: {
      type: "generic",
      currentAddress: "0x0000000000000000000000000000000000000001",
      currentChain,
      provider,
    },
  }) satisfies WidgetConfigChanges;

const yields = (["ethereum", "arbitrum", "polygon"] as const).map((network) => {
  const token = {
    network,
    name: `${network} deposit asset`,
    symbol: network.toUpperCase(),
    decimals: 18,
  };
  return yieldApiYieldDtoFixture({
    id: `${network}-test-staking`,
    metadata: {
      ...yieldApiYieldDtoFixture().metadata,
      name: `${network} staking opportunity`,
    },
    token,
    tokens: [token],
    inputTokens: [token],
    outputToken: token,
  });
});

describe("External provider dashboard chain", () => {
  it("replaces the selected opportunity when the host changes chain without remounting", async ({
    worker,
  }) => {
    worker.use(
      http.get(yieldApiRoute("/v1/networks"), () =>
        HttpResponse.json(yields.map((item) => ({ id: item.token.network })))
      ),
      http.get(legacyApiRoute("/v1/tokens"), ({ request }) => {
        const query = new URL(request.url).searchParams;
        const network = query.get("network");
        const types = query
          .getAll("yieldTypes")
          .flatMap((value) => value.split(","));
        const items = yields
          .filter(
            (item) =>
              (!network || item.token.network === network) &&
              (types.length === 0 || types.includes(item.mechanics.type))
          )
          .map((item) => ({ token: item.token, availableYields: [item.id] }));
        return HttpResponse.json(items);
      }),
      http.get(yieldApiRoute("/v1/yields"), () =>
        HttpResponse.json({
          items: yields,
          total: yields.length,
          offset: 0,
          limit: 100,
        })
      ),
      http.get(yieldApiRoute("/v1/yields/:yieldId"), ({ params }) =>
        HttpResponse.json(yields.find((item) => item.id === params.yieldId))
      )
    );
    const app = await mountWidget(config(42161));

    // The selected opportunity is the wallet chain's: its name leads the
    // details beside the form.
    await expect
      .element(app.getByText(/arbitrum staking opportunity/).first())
      .toBeInTheDocument();
    await expect
      .element(app.getByText("ARBITRUM", { exact: true }).first())
      .toBeInTheDocument();

    await app.update(config(137));

    await expect
      .element(app.getByText(/polygon staking opportunity/).first())
      .toBeInTheDocument();
    await expect
      .element(app.getByText("POLYGON", { exact: true }).first())
      .toBeInTheDocument();
    await expect
      .element(app.getByText("ARBITRUM", { exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(app.getByText(/arbitrum staking opportunity/))
      .not.toBeInTheDocument();
    await app.unmount();
  });
});
