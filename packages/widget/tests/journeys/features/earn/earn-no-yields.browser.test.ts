/**
 * A network without yields: Earn says so in both Layouts and leads to another
 * network, or to a wallet for a visitor.
 */
import { http, HttpResponse } from "msw";
import { avalanche, mainnet } from "viem/chains";
import { page } from "vitest/browser";

import { yieldApiYieldDtoFixture } from "../../../fixtures/index.ts";
import { legacyApiRoute, yieldApiRoute } from "../../../mocks/api-routes.ts";
import type { WidgetConfig } from "../../support/contract.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
} from "../../support/test-extend.ts";

const { id, token } = yieldApiYieldDtoFixture();

/** Avalanche earns in the fixture's yield; no other network has one. */
const onlyAvalancheEarns = (worker: TestWorker) =>
  worker.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json([{ id: "ethereum" }, { id: "avalanche-c" }])
    ),
    http.get(legacyApiRoute("/v1/tokens"), ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get("network") === "avalanche-c"
          ? [
              {
                availableYields: [id],
                token: { ...token, network: "avalanche-c" },
              },
            ]
          : []
      )
    ),
    http.get(yieldApiRoute("/v1/yields"), () =>
      HttpResponse.json({
        items: [
          yieldApiYieldDtoFixture({
            network: "avalanche-c",
            token: { ...token, network: "avalanche-c" },
          }),
        ],
        limit: 1,
        offset: 0,
        total: 1,
      })
    )
  );

const hostWallet = (switchChain: () => Promise<void>) =>
  ({
    type: "generic",
    currentAddress: "0x1111111111111111111111111111111111111111",
    currentChain: mainnet.id,
    supportedChainIds: [mainnet.id, avalanche.id],
    provider: {
      switchChain,
      signMessage: async () =>
        ({ type: "success", signature: "signature" }) as const,
      sendTransaction: async () =>
        ({ type: "success", txHash: "hash" }) as const,
    },
  }) satisfies WidgetConfig["externalProviders"];

describe.for([
  ["Compact", { layout: "compact" }],
  ["Compact, grouped", { layout: "compact", yieldGrouping: "category" }],
  ["Dashboard", { layout: "dashboard" }],
  ["Dashboard, flat", { layout: "dashboard", yieldGrouping: "flat" }],
] as const)("A network without yields in the %s Layout", ([, config]) => {
  it("is said, and leads to a network with some", async ({ worker }) => {
    onlyAvalancheEarns(worker);
    const externalProviders = hostWallet(async () => {
      await app.update({
        externalProviders: { ...externalProviders, currentChain: avalanche.id },
      });
    });
    const app = await mountWidget({ ...config, externalProviders });
    const noYields = app.getByTestId("earn-no-yields");
    await expect
      .element(noYields.getByText("No yields on this network"))
      .toBeVisible();
    await expect
      .element(app.getByTestId("stake-token-section"))
      .not.toBeInTheDocument();
    if (config.layout === "dashboard") {
      await expect
        .element(app.getByRole("tab", { name: "Earn", exact: true }))
        .toHaveAttribute("aria-selected", "true");
    }

    await noYields.getByRole("button", { name: "Switch network" }).click();
    await expect.element(noYields).not.toBeInTheDocument();
    await expect.element(app.getByTestId("stake-token-section")).toBeVisible();
  });

  it("asks a visitor to connect a wallet", async ({ worker }) => {
    onlyAvalancheEarns(worker);
    worker.use(
      http.get(legacyApiRoute("/v1/tokens"), () => HttpResponse.json([]))
    );
    const app = await mountWidget(config);
    const noYields = app.getByTestId("earn-no-yields");
    await expect
      .element(noYields.getByText("No yields available"))
      .toBeVisible();
    await noYields.getByRole("button", { name: "Connect wallet" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
  });
});
