import { http, HttpResponse } from "msw";
import { mainnet } from "viem/chains";

import {
  yieldApiYieldDtoFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { legacyApiRoute, yieldApiRoute } from "../../../mocks/api-routes.ts";
import type { WidgetConfig } from "../../support/contract.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

const externalProviders = {
  type: "generic",
  currentAddress: "0x1111111111111111111111111111111111111111",
  currentChain: mainnet.id,
  provider: {
    switchChain: async () => {},
    signMessage: async () =>
      ({ type: "success", signature: "signature" }) as const,
    sendTransaction: async () => ({ type: "success", txHash: "hash" }) as const,
  },
} satisfies WidgetConfig["externalProviders"];

const balances = legacyApiRoute(
  "/v2/networks/:network/addresses/:address/tokens"
);
const positions = yieldApiRoute("/v1/yields/balances");
const { token, id } = yieldApiYieldDtoFixture();
const balance = (amount: string) =>
  HttpResponse.json([{ token, amount, availableYields: [id] }]);
const noPositions = () => HttpResponse.json({ items: [], errors: [] });

describe("Earn wallet reads", () => {
  it("recovers a failed positions read and refreshes the wallet balance on Retry", async ({
    worker,
  }) => {
    worker.use(
      http.get(balances, () => balance("1.5")),
      http.post(positions, () => new HttpResponse(null, { status: 400 }))
    );
    const app = await mountWidget({ externalProviders });
    const failure = app.getByTestId("earn-load-failed");
    await expect.element(failure).toBeVisible();

    worker.use(
      http.get(balances, () => balance("3.25")),
      http.post(positions, noPositions)
    );
    await failure.getByRole("button", { name: "Try again" }).click();
    await expect.element(app.getByText("3.25 ETH available")).toBeVisible();
    await expect.element(app.getByText("Est. active balance")).toBeVisible();
    await app.unmount();
  });

  it("drops the previous account's balance and position estimate while the new account loads", async ({
    worker,
  }) => {
    const stake = yieldBalanceFixture({
      address: externalProviders.currentAddress,
      token,
    });
    worker.use(
      http.get(balances, () => balance("1.5")),
      http.post(positions, () =>
        HttpResponse.json({
          items: [{ yieldId: id, balances: [stake] }],
          errors: [],
        })
      )
    );
    const app = await mountWidget({ externalProviders });
    const previous = app.getByText("1.5 ETH available");
    const estimate = app.getByText("Est. active balance");
    await expect.element(previous).toBeVisible();
    await expect.element(estimate).toBeVisible();

    const scanning = Promise.withResolvers<void>();
    const scanned = Promise.withResolvers<void>();
    const loaded = Promise.withResolvers<void>();
    worker.use(
      http.get(balances, async () => {
        scanning.resolve();
        await scanned.promise;
        return balance("7.5");
      }),
      http.post(positions, async () => {
        await loaded.promise;
        return noPositions();
      })
    );
    try {
      await app.update({
        externalProviders: {
          ...externalProviders,
          currentAddress: "0x2222222222222222222222222222222222222222",
        },
      });
      await scanning.promise;
      await expect.element(previous).not.toBeInTheDocument();
      scanned.resolve();
      await expect.element(app.getByText("7.5 ETH available")).toBeVisible();
      await expect.element(app.getByTestId("select-opportunity")).toBeVisible();
      await expect.element(estimate).not.toBeInTheDocument();
    } finally {
      scanned.resolve();
      loaded.resolve();
    }
    await expect.element(estimate).toBeVisible();
    await app.unmount();
  });
});

const layouts = [
  ["Compact", "compact"],
  ["Dashboard", "dashboard"],
] as const;

describe.for(layouts)("Earn's balance in the %s Layout", ([, layout]) => {
  it("says it couldn't be loaded, and enters once Retry reads it", async ({
    worker,
  }) => {
    worker.use(
      http.get(balances, () => new HttpResponse(null, { status: 400 })),
      http.post(positions, noPositions)
    );
    const app = await mountWidget({ externalProviders, layout });
    const unread = app.getByRole("button", {
      name: "Couldn't load your balance",
    });
    await expect.element(unread).toBeDisabled();
    await app.getByTestId("number-input").fill("1");
    await expect.element(unread).toBeDisabled();

    worker.use(http.get(balances, () => balance("3.25")));
    const retry = app.getByRole("button", { name: "Try again" });
    await retry.click();
    await expect.element(app.getByText("3.25 ETH available")).toBeVisible();
    await expect.element(unread).not.toBeInTheDocument();
    await expect.element(retry).not.toBeInTheDocument();
    await expect
      .element(app.getByRole("button", { name: "Stake", exact: true }))
      .toBeEnabled();
  });
});
