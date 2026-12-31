/**
 * Page views (spec §7): every route reports `yield-page-view` with today's
 * page names and properties, in both Layouts. Each case walks one part of
 * the route table and pins the pages visited, in order.
 *
 * The walks visit no page twice and read each view once, in the order first
 * reported; the dashboard walks leave out its Earn tab and position page.
 * Separate cases pin that each view is reported once and that those two
 * dashboard pages report theirs (spec §15: the old Widget did neither).
 */
import { HttpResponse, http } from "msw";
import { avalanche, mainnet } from "viem/chains";
import { afterEach } from "vitest";
import { userEvent } from "vitest/browser";

import {
  borrowWalletAddress,
  makeBorrowAccountSnapshotDto,
  makeBorrowIntegrationDto,
  makeBorrowMarketDto,
  makeBorrowSupplyBalanceDto,
  wethTokenAddress,
} from "../fixtures/borrow.ts";
import {
  yieldApiActionDtoFixture,
  yieldApiTransactionDtoFixture,
} from "../fixtures/index.ts";
import {
  borrowApiRoute,
  legacyApiRoute,
  yieldApiRoute,
} from "../mocks/api-routes.ts";
import { setup as deepLinkSetup } from "./deep-links-flow/setup.ts";
import { setup as stakingSetup } from "./staking-flow/setup.ts";
import type { WidgetConfig, WidgetEventDetail } from "./support/contract.ts";
import { mockWalletListFactory } from "./support/mock-connector.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import type { TestWorker } from "./support/test-extend.ts";
import { describe, expect, it } from "./support/test-extend.ts";
import { setup as positionSetup } from "./trust-incentive-apy/setup.ts";

type PageView = WidgetEventDetail["yield-page-view"];
type Layout = NonNullable<WidgetConfig["layout"]>;

const layouts = [
  "compact",
  "dashboard",
] as const satisfies ReadonlyArray<Layout>;

const transactionHash =
  "0x5c2e4ac81fa12b8e935e1cf5e39eda4594d75e82da0c9b44c6d85f20214452fb";

/** Mounts the Widget, recording its page views. */
const mountRecording = async (
  config: Parameters<typeof mountWidget>[0],
  options: Parameters<typeof mountWidget>[1] = {}
) => {
  const views: Array<PageView> = [];
  const app = await mountWidget(config, {
    ...options,
    listeners: {
      ...options.listeners,
      "yield-page-view": (event) => views.push(event.detail),
    },
  });
  return { app, views };
};

const view = (page: PageView["page"]): PageView => ({ page, properties: {} });

/** The pages visited: each view once, in the order first reported. */
const visits = (views: ReadonlyArray<PageView>) => {
  const seen = new Set<string>();
  return views.filter((pageView) => {
    const key = JSON.stringify(pageView);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Pages the old dashboard does not report; their own cases pin them. */
const unreportedDashboardPages = new Set(["Earn", "Position details"]);

/**
 * The pages a walk visited, in the dashboard without the pages it does not
 * report today; applied to the expected walk too.
 */
const walk = (views: ReadonlyArray<PageView>, layout: Layout) =>
  visits(views).filter(
    ({ page }) => layout === "compact" || !unreportedDashboardPages.has(page)
  );

/** An EVM wallet on Avalanche that signs and sends what it is asked to. */
const avalancheWallet = (account: string) =>
  mockWalletListFactory({
    accounts: [account as `0x${string}`],
    requestFn: async ({ method }) => {
      switch (method) {
        case "eth_sendTransaction":
          return transactionHash;
        case "eth_chainId":
          return avalanche.id;
        case "eth_requestAccounts":
          return [account];
        default:
          throw new Error(`unhandled method ${method}`);
      }
    },
  });

/** Answers an exit (unstake) of `yieldId` with one transaction that confirms. */
const exitAction = (worker: TestWorker, yieldId: string, account: string) => {
  const unsignedTransaction = JSON.stringify({
    from: account,
    gasLimit: "56572",
    value: "0",
    to: "0x2b2c81e08f1af8835a78bb2a90ae924ace0ea4be",
    data: "0x5bcb2fc6",
    nonce: 122,
    type: 2,
    maxFeePerGas: "50000000000",
    maxPriorityFeePerGas: "0",
    chainId: avalanche.id,
  });
  const transaction = (status: "CONFIRMED" | "CREATED") =>
    yieldApiTransactionDtoFixture({
      id: "exit-transaction",
      network: "avalanche-c",
      status,
      type: "UNSTAKE",
      unsignedTransaction,
      ...(status === "CONFIRMED" ? { hash: transactionHash } : {}),
    });
  worker.use(
    http.post(yieldApiRoute("/v1/actions/exit"), () =>
      HttpResponse.json(
        yieldApiActionDtoFixture({
          id: "exit-action",
          type: "UNSTAKE",
          yieldId,
          address: account,
          amount: "1",
          transactions: [transaction("CREATED")],
        })
      )
    ),
    http.put(yieldApiRoute("/v1/transactions/:transactionId/submit-hash"), () =>
      HttpResponse.json(transaction("CONFIRMED"))
    ),
    http.get(yieldApiRoute("/v1/transactions/:transactionId"), () =>
      HttpResponse.json(transaction("CONFIRMED"))
    )
  );
};

const tabPages = {
  Activity: "Activity",
  Borrow: "Borrow",
  Manage: "Positions",
} as const satisfies Readonly<Record<string, PageView["page"]>>;

/**
 * Opens a tab and waits for its page to report its view. The first visit
 * loads the page's module, and a tab left before that never showed its page.
 */
const openTab = async (
  { app, views }: Awaited<ReturnType<typeof mountRecording>>,
  tab: keyof typeof tabPages
) => {
  await app.getByRole("tab", { name: tab, exact: true }).click();
  await expect.poll(() => views).toContainEqual(view(tabPages[tab]));
};

const confirm = (app: MountedWidget) =>
  userEvent.click(app.getByRole("button", { exact: true, name: "Confirm" }));

// Deep links set the page URL; each case starts from the test page's own.
const testPage = window.location.href;
afterEach(() => window.history.replaceState(null, "", testPage));

describe.each(layouts)("Page views in the %s Layout", (layout) => {
  it("reports Earn, then each step of a stake", async ({ worker }) => {
    const { customConnectors, account } = await stakingSetup(worker);
    const { app, views } = await mountRecording(
      { layout },
      { wallets: customConnectors }
    );
    await expect
      .element(app.getByText(account.slice(0, 4), { exact: false }).first())
      .toBeInTheDocument();

    // The catalog's only yield is selected.
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    await userEvent.click(
      app.getByRole("button", { name: "Stake", exact: true }).last()
    );
    await confirm(app);
    await expect
      .element(
        app.getByRole("heading", { name: "Successfully staked 0.1 AVAX" }),
        {
          timeout: 10_000,
        }
      )
      .toBeInTheDocument();

    await expect
      .poll(() => walk(views, layout))
      .toEqual(
        walk(
          [
            view("Earn"),
            view("Stake review"),
            view("Staking steps"),
            view("Stake complete"),
          ],
          layout
        )
      );
  });

  it("reports a position's page with its yield, then each step of an exit", async ({
    worker,
  }) => {
    const { account, yieldId } = await positionSetup(worker, {
      editableAmounts: true,
    });
    exitAction(worker, yieldId, account);
    const { app, views } = await mountRecording(
      { layout },
      { wallets: avalancheWallet(account) }
    );

    await openTab({ app, views }, "Manage");
    await app.getByText("Trust USDA Earn").first().click();
    const tabs = app.getByRole("tablist", { name: "Position actions" });
    await expect
      .element(tabs.getByRole("tab", { name: "Withdraw", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    await userEvent.click(app.getByRole("textbox", { name: "Amount" }));
    await userEvent.keyboard("{Control>}a{/Control}{Backspace}1");
    await userEvent.click(app.getByRole("button", { name: "Withdraw" }).last());
    await confirm(app);
    await expect
      .element(
        app.getByRole("heading", { name: "Successfully withdrawn 1 USDA" }),
        {
          timeout: 10_000,
        }
      )
      .toBeInTheDocument();

    await expect
      .poll(() => walk(views, layout))
      .toEqual(
        walk(
          [
            view("Earn"),
            view("Positions"),
            {
              page: "Position details",
              properties: { yield: "Trust USDA Earn" },
            },
            view("Unstake review"),
            view("Unstake steps"),
            view("Unstake complete"),
          ],
          layout
        )
      );
  });

  it("reports each step of a pending action", async ({ worker }) => {
    const { customConnectors, setUrl, account, avaxLiquidStaking } =
      await deepLinkSetup(worker);
    setUrl({
      accountId: account,
      yieldId: avaxLiquidStaking.id,
      pendingaction: "CLAIM_REWARDS",
    });
    const { app, views } = await mountRecording(
      { layout },
      { wallets: customConnectors }
    );

    await confirm(app);
    await expect
      .element(
        app.getByRole("heading", { name: /^Successfully claimed rewards/ }),
        {
          timeout: 10_000,
        }
      )
      .toBeInTheDocument();

    await expect
      .poll(() => walk(views, layout))
      .toEqual(
        walk(
          [
            // The deep link opens the compact Layout on Earn first.
            view("Earn"),
            view("Pending action review"),
            view("Pending action steps"),
            view("Pending action complete"),
          ],
          layout
        )
      );
  });

  it("reports the tabs and an action's receipt from Activity", async ({
    worker,
  }) => {
    const account = "0x0000000000000000000000000000000000000001";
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
    const { app, views } = await mountRecording(
      { layout },
      { wallets: mockWalletListFactory({ accounts: [account] }) }
    );

    await openTab({ app, views }, "Manage");
    await openTab({ app, views }, "Activity");
    // The dashboard opens the newest action's receipt beside the list;
    // choosing it again would open it again.
    if (layout === "compact") await app.getByText("Deposited ETH").click();
    await expect
      .element(app.getByRole("heading", { name: "Deposited ETH" }))
      .toBeVisible();

    await expect
      .poll(() => walk(views, layout))
      .toEqual(
        walk(
          [
            view("Earn"),
            view("Positions"),
            view("Activity"),
            // An action's receipt reports its intent's Review.
            view("Stake review"),
          ],
          layout
        )
      );
  });
});

describe("Page view count", () => {
  it("reports each page view once", async () => {
    const account = "0x0000000000000000000000000000000000000001";
    const { app, views } = await mountRecording(
      {},
      { wallets: mockWalletListFactory({ accounts: [account] }) }
    );

    await openTab({ app, views }, "Manage");
    await openTab({ app, views }, "Activity");
    await expect
      .element(
        app.getByRole("tab", {
          name: "Activity",
          exact: true,
          selected: true,
        })
      )
      .toBeVisible();

    await expect
      .poll(() => views)
      .toEqual([view("Earn"), view("Positions"), view("Activity")]);
  });
});

describe("Dashboard page views", () => {
  it("reports Earn once", async () => {
    const account = "0x0000000000000000000000000000000000000001";
    const { app, views } = await mountRecording(
      { layout: "dashboard" },
      { wallets: mockWalletListFactory({ accounts: [account] }) }
    );

    await openTab({ app, views }, "Manage");
    await expect
      .element(
        app.getByRole("tab", { name: "Manage", exact: true, selected: true })
      )
      .toBeVisible();

    await expect.poll(() => views).toEqual([view("Earn"), view("Positions")]);
  });

  it("reports a position's page once, with its yield", async ({ worker }) => {
    const { customConnectors } = await positionSetup(worker);
    const { app, views } = await mountRecording(
      { layout: "dashboard" },
      { wallets: customConnectors }
    );

    await openTab({ app, views }, "Manage");
    await app.getByText("Trust USDA Earn").first().click();
    await expect
      .element(app.getByRole("tablist", { name: "Position actions" }))
      .toBeVisible();

    await expect
      .poll(() => views.filter(({ page }) => page === "Position details"))
      .toEqual([
        { page: "Position details", properties: { yield: "Trust USDA Earn" } },
      ]);
  });
});

describe("Page views of Borrow in the dashboard Layout", () => {
  it("reports Borrow, a market position, then each step of its action", async ({
    worker,
  }) => {
    const integration = makeBorrowIntegrationDto({ name: "Aave V3 Borrow" });
    const market = makeBorrowMarketDto();
    const position = makeBorrowAccountSnapshotDto({
      supplyBalances: [
        makeBorrowSupplyBalanceDto({
          pendingActions: [
            {
              args: {
                amountRaw: "500000000000000000",
                marketId: market.id,
                tokenAddress: wethTokenAddress,
              },
              label: "Withdraw",
              type: "withdraw",
            },
          ],
          positionState: {
            availableToBorrowUsd: "450",
            currentLtv: "0.4",
            healthFactor: "2.125",
            liquidationThreshold: "0.85",
          },
        }),
      ],
      totalCollateralUsd: "1000",
      totalSuppliedUsd: "1000",
    });
    let submitted = false;
    const action = () => ({
      action: "withdraw",
      address: borrowWalletAddress,
      createdAt: "2026-01-01T00:00:00.000Z",
      currentStep: 1,
      hasNextStep: false,
      id: "withdraw-action",
      integrationId: integration.id,
      rawArguments: {
        amount: "0.1",
        marketId: market.id,
        tokenAddress: wethTokenAddress,
      },
      status: submitted ? "SUCCESS" : "CREATED",
      totalSteps: 1,
      transactions: [
        {
          address: borrowWalletAddress,
          chainId: "1",
          id: "withdraw-transaction",
          network: "ethereum",
          signablePayload: JSON.stringify({
            data: "0xabcdef",
            from: borrowWalletAddress,
            gasLimit: "21000",
            maxFeePerGas: "9",
            maxPriorityFeePerGas: "2",
            to: "0x0000000000000000000000000000000000000002",
            type: 2,
          }),
          signingFormat: "EVM_TRANSACTION",
          status: submitted ? "CONFIRMED" : "WAITING_FOR_SIGNATURE",
          type: "WITHDRAW",
        },
      ],
    });
    worker.use(
      http.get(borrowApiRoute("/v1/integrations"), () =>
        HttpResponse.json([integration])
      ),
      http.get(borrowApiRoute("/v1/markets"), () =>
        HttpResponse.json({ items: [market], limit: 100, offset: 0, total: 1 })
      ),
      http.get(borrowApiRoute("/v1/positions"), () =>
        HttpResponse.json(position)
      ),
      http.post(borrowApiRoute("/v1/actions"), () =>
        HttpResponse.json(action())
      ),
      http.get(borrowApiRoute("/v1/actions/withdraw-action"), () =>
        HttpResponse.json(action())
      ),
      http.post(
        borrowApiRoute("/v1/transactions/:transactionId/submit"),
        () => {
          submitted = true;
          return HttpResponse.json({
            link: `https://etherscan.io/tx/${transactionHash}`,
            status: "BROADCASTED",
            transactionHash,
          });
        }
      ),
      http.get(legacyApiRoute("/v1/tokens"), () => HttpResponse.json([]))
    );
    const { app, views } = await mountRecording({
      borrowEnabled: true,
      layout: "dashboard",
      externalProviders: {
        currentAddress: borrowWalletAddress,
        currentChain: mainnet.id,
        supportedChainIds: [mainnet.id],
        type: "generic",
        provider: {
          sendTransaction: async () =>
            ({ type: "success", txHash: transactionHash }) as const,
          signMessage: async () =>
            ({ type: "success", signature: "signature" }) as const,
          signTypedData: async () => ({
            type: "success",
            signature: "0xsignature",
          }),
          sendBorrowTransaction: async () => ({
            type: "success",
            txHash: transactionHash,
          }),
          switchChain: async () => {},
        },
      },
    });

    await openTab({ app, views }, "Borrow");
    await openTab({ app, views }, "Manage");
    await userEvent.click(app.getByText("WETH/USDC"));
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    await app.getByRole("button", { name: "Review withdrawal" }).click();
    await confirm(app);
    await expect.poll(() => app.hook("borrow-complete-page")).not.toBeNull();

    await expect
      .poll(() =>
        // The dashboard's Earn tab is pinned by its own case.
        visits(views).filter(({ page }) => page !== "Earn")
      )
      .toEqual([
        view("Borrow"),
        view("Positions"),
        view("Position details"),
        view("Borrow review"),
        view("Borrow steps"),
        view("Borrow complete"),
      ]);
  });
});
