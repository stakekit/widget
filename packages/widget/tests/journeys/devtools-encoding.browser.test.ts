/**
 * Effect UI's DevTools encode every component's props, Model, messages,
 * events, shared values and query results to JSON through their Schemas
 * (`MessageLog.makeEncoder`). A Schema with no JSON form makes the encoder
 * send a placeholder and log a "failed to encode" warning, so the DevTools
 * show nothing for it. These walks attach a MessageLog the way the DevTools
 * do (the `effect/ui/devtools` hook on the window), encode every entry with
 * the DevTools' encoder, and pin that nothing fails to encode on Earn, the
 * account dialog, Positions, Activity and Borrow.
 */
import { MessageLog } from "effect/ui";
import { HttpResponse, http } from "msw";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach } from "vitest";
import { page } from "vitest/browser";

import {
  borrowWalletAddress,
  makeBorrowAccountSnapshotDto,
  makeBorrowIntegrationDto,
  makeBorrowMarketDto,
  makeBorrowSupplyBalanceDto,
} from "../fixtures/borrow.ts";
import { yieldApiActionDtoFixture } from "../fixtures/index.ts";
import { borrowApiRoute, yieldApiRoute } from "../mocks/api-routes.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";
import { setup as positionSetup } from "./trust-incentive-apy/setup.ts";

/** Where Effect UI looks for the DevTools on the window (development only). */
const devToolsKey = Symbol.for("effect/ui/devtools");

let warnings: Array<string> = [];

beforeEach(() => {
  warnings = [];
  const encoder = MessageLog.makeEncoder({
    onWarning: (message) => warnings.push(message),
  });
  Reflect.set(window, devToolsKey, {
    messageLog: {
      enabled: true,
      record: (entry: MessageLog.Entry) => void encoder.encode(entry),
    },
    controllables: { register: () => () => {} },
  });
});

// The position setup sets the page URL; each case starts from the test page's own.
const testPage = window.location.href;

afterEach(() => {
  Reflect.deleteProperty(window, devToolsKey);
  window.history.replaceState(null, "", testPage);
});

describe.each(["compact", "dashboard"] as const)(
  "DevTools encoding in the %s Layout",
  (layout) => {
    it("encodes Earn, the account dialog, Positions and Activity", async ({
      worker,
    }) => {
      const { account, customConnectors } = await positionSetup(worker);
      worker.use(
        http.get(yieldApiRoute("/v1/actions"), () =>
          HttpResponse.json({
            items: [
              yieldApiActionDtoFixture({
                address: account,
                amount: "1.25",
                completedAt: "2026-01-02T10:05:00.000Z",
                createdAt: "2026-01-02T10:00:00.000Z",
                id: "completed-stake",
                status: "SUCCESS",
                type: "STAKE",
              }),
            ],
            limit: 20,
            offset: 0,
            total: 1,
          })
        )
      );
      const app = await mountWidget({ layout }, { wallets: customConnectors });

      const trigger = app.getByRole("button", {
        name: `${account.slice(0, 4)}…${account.slice(-4)}`,
        exact: true,
      });
      await trigger.click();
      const dialog = page.getByRole("dialog", { name: "Account", exact: true });
      await expect.element(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      await expect.element(dialog).not.toBeInTheDocument();

      await app.getByRole("tab", { name: "Activity", exact: true }).click();
      await expect
        .element(app.getByText("Deposited ETH").first())
        .toBeVisible();
      // The dashboard opens the newest action's receipt beside the list.
      if (layout === "compact") {
        await app.getByText("Deposited ETH").click();
        await expect
          .element(app.getByRole("heading", { name: "Deposited ETH" }))
          .toBeVisible();
        await app.getByRole("button", { name: /back/i }).click();
      }

      await app.getByRole("tab", { name: "Manage", exact: true }).click();
      await expect
        .element(app.getByText("Trust USDA Earn").first())
        .toBeVisible();
      await app.getByText("Trust USDA Earn").first().click();
      await expect
        .element(app.getByRole("tablist", { name: "Position actions" }))
        .toBeVisible();

      expect(warnings).toEqual([]);
    });
  }
);

describe("DevTools encoding of Borrow", () => {
  it("encodes Borrow and its positions", async ({ worker }) => {
    const integration = makeBorrowIntegrationDto({ name: "Aave V3 Borrow" });
    const market = makeBorrowMarketDto();
    worker.use(
      http.get(borrowApiRoute("/v1/integrations"), () =>
        HttpResponse.json([integration])
      ),
      http.get(borrowApiRoute("/v1/markets"), () =>
        HttpResponse.json({ items: [market], limit: 100, offset: 0, total: 1 })
      ),
      http.get(borrowApiRoute("/v1/positions"), () =>
        HttpResponse.json(
          makeBorrowAccountSnapshotDto({
            supplyBalances: [makeBorrowSupplyBalanceDto()],
            totalCollateralUsd: "1000",
            totalSuppliedUsd: "1000",
          })
        )
      )
    );
    const app = await mountWidget({
      borrowEnabled: true,
      layout: "dashboard",
      externalProviders: {
        currentAddress: borrowWalletAddress,
        currentChain: mainnet.id,
        supportedChainIds: [mainnet.id],
        type: "generic",
        provider: {
          sendTransaction: async () =>
            ({ type: "success", txHash: "0xhash" }) as const,
          signMessage: async () =>
            ({ type: "success", signature: "signature" }) as const,
          signTypedData: async () => ({
            type: "success",
            signature: "0xsignature",
          }),
          sendBorrowTransaction: async () => ({
            type: "success",
            txHash: "0xhash",
          }),
          switchChain: async () => {},
        },
      },
    });

    await app.getByRole("tab", { name: "Borrow", exact: true }).click();
    await expect.element(app.getByTestId("number-input").first()).toBeVisible();
    await app.getByRole("tab", { name: "Manage", exact: true }).click();
    await expect.element(app.getByText("WETH/USDC").first()).toBeVisible();
    await app.getByText("WETH/USDC").first().click();
    await expect.element(app.getByTestId("position-page-back")).toBeVisible();

    expect(warnings).toEqual([]);
  });
});
