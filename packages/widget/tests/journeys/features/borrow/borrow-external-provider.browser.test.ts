import { HttpResponse, http } from "msw";
import { base, mainnet, polygon } from "viem/chains";
import { userEvent } from "vitest/browser";

import {
  borrowWalletAddress,
  makeBorrowAccountSnapshotDto,
  makeBorrowIntegrationDto,
  makeBorrowMarketDto,
  makeBorrowSupplyBalanceDto,
  wethTokenAddress,
} from "../../../fixtures/borrow.ts";
import { borrowApiRoute, yieldApiRoute } from "../../../mocks/api-routes.ts";
import type {
  SKBorrowSignatureResult,
  SKBorrowTx,
  SKBorrowTxMeta,
  SKBorrowTxResult,
  SKBorrowWallet,
  SKEip712TypedData,
  WidgetConfigChanges,
} from "../../support/contract.ts";
import { type MountedWidget, mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it, vi } from "../../support/test-extend.ts";

const account = borrowWalletAddress;
const transactionHash =
  "0x1111111111111111111111111111111111111111111111111111111111111111";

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

const typedData = {
  domain: {
    chainId: 1,
    name: "Borrow Authorization",
    verifyingContract: "0x0000000000000000000000000000000000000002",
    version: "1",
  },
  message: { owner: account },
  primaryType: "Authorization",
  types: {
    Authorization: [{ name: "owner", type: "address" }],
  },
} as const satisfies SKEip712TypedData;

const authorizeTransaction = {
  address: account,
  chainId: "1",
  id: "authorize-transaction",
  network: "ethereum",
  signablePayload: JSON.stringify({
    ...typedData,
    types: {
      ...typedData.types,
      EIP712Domain: [{ name: "name", type: "string" }],
    },
  }),
  signingFormat: "EIP712_TYPED_DATA",
  status: "WAITING_FOR_SIGNATURE",
  type: "AUTHORIZE",
} as const;

const withdrawTransaction = {
  address: account,
  chainId: "1",
  id: "withdraw-transaction",
  network: "ethereum",
  signablePayload: JSON.stringify({
    data: "0xabcdef",
    from: account,
    gasLimit: "21000",
    maxFeePerGas: "9",
    maxPriorityFeePerGas: "2",
    to: "0x0000000000000000000000000000000000000002",
    type: 2,
  }),
  signingFormat: "EVM_TRANSACTION",
  status: "WAITING_FOR_SIGNATURE",
  type: "WITHDRAW",
} as const;

const makeBorrowApi = ({
  failFirstSubmit = false,
}: {
  readonly failFirstSubmit?: boolean;
} = {}) => {
  const submitted = new Map<string, unknown>();
  let submitAttempts = 0;
  const action = (transactions: ReadonlyArray<{ readonly id: string }>) => ({
    action: "withdraw",
    address: account,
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
    status: transactions.every(({ id }) => submitted.has(id))
      ? "SUCCESS"
      : "CREATED",
    totalSteps: 1,
    transactions: transactions.map((transaction) => ({
      ...transaction,
      status: submitted.has(transaction.id)
        ? "CONFIRMED"
        : "WAITING_FOR_SIGNATURE",
    })),
  });

  return {
    handlers: (transactions: ReadonlyArray<{ readonly id: string }>) => [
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
        HttpResponse.json(action(transactions))
      ),
      http.get(borrowApiRoute("/v1/actions/withdraw-action"), () =>
        HttpResponse.json(action(transactions))
      ),
      http.post(
        borrowApiRoute("/v1/transactions/:transactionId/submit"),
        async ({ params, request }) => {
          submitAttempts += 1;
          if (failFirstSubmit && submitAttempts === 1) {
            return new HttpResponse(null, { status: 400 });
          }
          submitted.set(String(params.transactionId), await request.json());
          return HttpResponse.json({
            link: `https://etherscan.io/tx/${transactionHash}`,
            status: "BROADCASTED",
            transactionHash,
          });
        }
      ),
    ],
    submitted,
  };
};

const makeWallet = (
  callbacks: Pick<SKBorrowWallet, "sendBorrowTransaction"> &
    Partial<Pick<SKBorrowWallet, "signTypedData">>
): SKBorrowWallet => ({
  sendTransaction: async () =>
    ({ type: "success", txHash: "yield-hash" }) as const,
  signMessage: async () =>
    ({ type: "success", signature: "signature" }) as const,
  signTypedData: async () => ({ type: "success", signature: "0xsignature" }),
  switchChain: async () => {},
  ...callbacks,
});

const broadcastSuccess: SKBorrowTxResult = {
  type: "success",
  txHash: transactionHash,
};

const completePageShown = (app: MountedWidget) =>
  app.hook("borrow-complete-page") !== null;

const stepsPageShown = (app: MountedWidget) =>
  app.hook("borrow-steps-page") !== null;

const renderBorrowApp = (wallet: SKBorrowWallet) =>
  mountWidget({
    borrowEnabled: true,
    layout: "dashboard",
    externalProviders: {
      currentAddress: account,
      currentChain: mainnet.id,
      provider: wallet,
      supportedChainIds: [mainnet.id],
      type: "generic",
    },
  });

// Confirms a withdraw; a fast host can finish the flow before Steps renders.
const confirmWithdraw = async (app: MountedWidget) => {
  await userEvent.click(app.getByText("Manage"));
  await userEvent.click(app.getByText("WETH/USDC"));
  // The position's only action, Withdraw, opens inline without tabs.
  await userEvent.click(app.getByTestId("number-input"));
  await userEvent.keyboard("0.1");
  await app.getByRole("button", { name: "Review withdrawal" }).click();
  await app.getByRole("button", { name: "Confirm" }).click();
};

describe("Borrow with an external provider", () => {
  it("signs typed data and broadcasts through the host with Borrow metadata", async ({
    worker,
  }) => {
    const api = makeBorrowApi();
    const preparation = Promise.withResolvers<void>();
    worker.use(
      http.post(borrowApiRoute("/v1/actions"), async () => {
        await preparation.promise;
      }),
      ...api.handlers([authorizeTransaction, withdrawTransaction])
    );
    const broadcast = Promise.withResolvers<SKBorrowTxResult>();
    const signTypedData = vi.fn(
      async (
        _typedData: SKEip712TypedData,
        _txMeta: SKBorrowTxMeta
      ): Promise<SKBorrowSignatureResult> => ({
        type: "success",
        signature: "0xsignature",
      })
    );
    const sendBorrowTransaction = vi.fn(
      (_tx: SKBorrowTx, _txMeta: SKBorrowTxMeta) => broadcast.promise
    );

    const app = await renderBorrowApp(
      makeWallet({ sendBorrowTransaction, signTypedData })
    );
    try {
      await confirmWithdraw(app);
      const preparing = app.getByRole("button", {
        name: "Preparing your transactions",
      });
      await expect.element(preparing).toBeDisabled();
      await expect.element(preparing).toHaveAttribute("aria-busy", "true");
    } finally {
      preparation.resolve();
    }

    await expect.poll(() => sendBorrowTransaction).toHaveBeenCalledOnce();
    await expect
      .element(app.getByTestId("transaction-flow-back"))
      .toBeEnabled();
    // The host was asked to send it, which leaving can't take back.
    await expect
      .element(app.getByRole("button", { name: "Leave" }))
      .toBeEnabled();
    await expect
      .element(
        app.getByText("Leaving doesn't cancel the request in your wallet.")
      )
      .toBeInTheDocument();
    expect(app.getByRole("button", { name: "Cancel" }).query()).toBeNull();

    broadcast.resolve(broadcastSuccess);
    await expect.poll(() => completePageShown(app)).toBe(true);

    expect(signTypedData).toHaveBeenCalledWith(
      typedData,
      expect.objectContaining({
        actionId: "withdraw-action",
        actionType: "withdraw",
        txId: authorizeTransaction.id,
        txType: "AUTHORIZE",
      })
    );
    expect(sendBorrowTransaction).toHaveBeenCalledWith(
      {
        type: "evm",
        tx: {
          chainId: "0x1",
          data: "0xabcdef",
          from: account,
          gas: "0x5208",
          maxFeePerGas: "0x9",
          maxPriorityFeePerGas: "0x2",
          to: "0x0000000000000000000000000000000000000002",
          type: "0x2",
          value: undefined,
        },
      },
      expect.objectContaining({
        actionId: "withdraw-action",
        txId: withdrawTransaction.id,
        txType: "WITHDRAW",
      })
    );
    expect(Object.fromEntries(api.submitted)).toEqual({
      [authorizeTransaction.id]: { signedPayload: "0xsignature" },
      [withdrawTransaction.id]: { transactionHash },
    });

    await app.unmount();
  });

  it("leaves after hash submission fails and registers the held hash", async ({
    worker,
  }) => {
    const api = makeBorrowApi({ failFirstSubmit: true });
    worker.use(...api.handlers([withdrawTransaction]));
    const sendBorrowTransaction = vi
      .fn<SKBorrowWallet["sendBorrowTransaction"]>()
      .mockResolvedValueOnce({ type: "error", error: "Blocked by host policy" })
      .mockResolvedValue(broadcastSuccess);

    const app = await renderBorrowApp(makeWallet({ sendBorrowTransaction }));
    await confirmWithdraw(app);

    // The failure shows once, on its step, with the host's reason.
    await expect
      .element(
        app
          .getByTestId("borrow-steps")
          .getByText("Blocked by host policy", { exact: false })
      )
      .toBeInTheDocument();
    await expect
      .element(app.getByRole("button", { name: "Cancel" }))
      .toBeEnabled();

    await app.getByRole("button", { name: "Try again" }).click();
    await expect
      .element(
        app
          .getByTestId("borrow-steps")
          .getByText(
            "We don't know yet whether the transaction went through.",
            { exact: false }
          )
      )
      .toBeInTheDocument();
    expect(api.submitted.has(withdrawTransaction.id)).toBe(false);
    await expect
      .element(app.getByTestId("transaction-flow-back"))
      .toBeEnabled();

    // The host broadcast the transaction: the footer offers Leave, not
    // Cancel, and leaving asks first.
    await app.getByRole("button", { name: "Leave" }).click();
    await app
      .getByTestId("leave-confirmation")
      .getByRole("button", { name: "Leave" })
      .click();
    await expect.poll(() => stepsPageShown(app)).toBe(false);
    await expect
      .poll(() => api.submitted.get(withdrawTransaction.id))
      .toEqual({ transactionHash });
    expect(sendBorrowTransaction).toHaveBeenCalledTimes(2);
    expect(completePageShown(app)).toBe(false);

    await app.unmount();
  });

  it("treats a wallet cancellation as a retryable step, not a failure", async ({
    worker,
  }) => {
    const api = makeBorrowApi();
    worker.use(...api.handlers([withdrawTransaction]));
    const sendBorrowTransaction = vi
      .fn<SKBorrowWallet["sendBorrowTransaction"]>()
      .mockResolvedValueOnce({ type: "cancelled" })
      .mockResolvedValue(broadcastSuccess);

    const app = await renderBorrowApp(makeWallet({ sendBorrowTransaction }));
    await confirmWithdraw(app);

    await expect
      .element(
        app
          .getByTestId("borrow-steps")
          .getByText("Nothing was sent. Try again when you're ready.")
      )
      .toBeInTheDocument();
    await expect
      .element(app.getByText("Withdrawal failed"))
      .not.toBeInTheDocument();
    const cancel = app.getByRole("button", { name: "Cancel" });
    await expect.element(cancel).toBeEnabled();

    // Try again leads the page's footer, full width above Cancel, under the
    // steps rather than inside the failed one.
    const retry = app.getByRole("button", { name: "Try again" });
    await expect.element(retry).toBeVisible();
    const retryElement = retry.element();
    expect(app.hook("borrow-steps-retry")).toBe(retryElement);
    expect(retryElement.closest("li")).toBeNull();
    const steps = app.getByRole("list", { name: "Transaction progress" });
    const stepsBox = steps.element().getBoundingClientRect();
    const retryBox = retryElement.getBoundingClientRect();
    const cancelBox = cancel.element().getBoundingClientRect();
    expect(retryBox.top).toBeGreaterThanOrEqual(stepsBox.bottom);
    expect(retryBox.bottom).toBeLessThanOrEqual(cancelBox.top);
    expect(retryBox.left).toBe(cancelBox.left);
    expect(retryBox.width).toBe(cancelBox.width);

    await retry.click();
    await expect.poll(() => completePageShown(app)).toBe(true);
    expect(sendBorrowTransaction).toHaveBeenCalledTimes(2);

    await app.unmount();
  });

  it("tracks a transaction the host broadcast before failing instead of signing it again", async ({
    worker,
  }) => {
    const api = makeBorrowApi();
    worker.use(...api.handlers([withdrawTransaction]));
    const sendBorrowTransaction = vi
      .fn<SKBorrowWallet["sendBorrowTransaction"]>()
      .mockResolvedValue({
        type: "error",
        error: "Receipt timed out",
        txHash: transactionHash,
      });

    const app = await renderBorrowApp(makeWallet({ sendBorrowTransaction }));
    await confirmWithdraw(app);

    await expect.poll(() => completePageShown(app)).toBe(true);
    expect(sendBorrowTransaction).toHaveBeenCalledOnce();
    expect(api.submitted.get(withdrawTransaction.id)).toEqual({
      transactionHash,
    });

    await app.unmount();
  });

  it("ends a position's flow on its position from Steps' back while the host holds the request", async ({
    worker,
  }) => {
    const api = makeBorrowApi();
    worker.use(...api.handlers([withdrawTransaction]));
    const sendBorrowTransaction = vi.fn<
      SKBorrowWallet["sendBorrowTransaction"]
    >(() => new Promise(() => {}));

    const app = await renderBorrowApp(makeWallet({ sendBorrowTransaction }));
    await confirmWithdraw(app);
    await expect.poll(() => sendBorrowTransaction).toHaveBeenCalledOnce();

    // One header heads Steps, and its back leaves as the footer does.
    await expect
      .element(app.getByTestId("position-page-back"))
      .not.toBeInTheDocument();
    await app.getByRole("button", { name: "Back", exact: true }).click();
    await app
      .getByTestId("leave-confirmation")
      .getByRole("button", { name: "Leave" })
      .click();

    await expect.poll(() => stepsPageShown(app)).toBe(false);
    await expect.element(app.getByTestId("position-page-back")).toBeVisible();
    expect(app.getByRole("button", { name: "Confirm" }).query()).toBeNull();
    expect(sendBorrowTransaction).toHaveBeenCalledOnce();

    await app.unmount();
  });

  it("finishes a position's flow from Complete's back, not to Review", async ({
    worker,
  }) => {
    const api = makeBorrowApi();
    worker.use(...api.handlers([withdrawTransaction]));
    const sendBorrowTransaction = vi
      .fn<SKBorrowWallet["sendBorrowTransaction"]>()
      .mockResolvedValue(broadcastSuccess);

    const app = await renderBorrowApp(makeWallet({ sendBorrowTransaction }));
    await confirmWithdraw(app);
    await expect.poll(() => completePageShown(app)).toBe(true);

    await expect
      .element(app.getByTestId("position-page-back"))
      .not.toBeInTheDocument();
    await app.getByRole("button", { name: "Back", exact: true }).click();

    await expect.poll(() => completePageShown(app)).toBe(false);
    await expect.element(app.getByTestId("position-page-back")).toBeVisible();
    expect(app.getByRole("button", { name: "Confirm" }).query()).toBeNull();

    await app.unmount();
  });
});

describe("Borrow on a network outside Borrow", () => {
  it("switches the host wallet to a chosen Borrow chain and loads its markets", async ({
    worker,
  }) => {
    const marketNetworks: Array<string | null> = [];
    const baseIntegration = { ...integration, networks: ["base"] };
    const baseMarket = { ...market, id: "aave-v3-base-usdc", network: "base" };
    worker.use(
      http.get(yieldApiRoute("/v1/networks"), () =>
        HttpResponse.json([
          { id: "ethereum" },
          { id: "base" },
          { id: "polygon" },
        ])
      ),
      http.get(borrowApiRoute("/v1/integrations"), () =>
        HttpResponse.json([baseIntegration])
      ),
      http.get(borrowApiRoute("/v1/markets"), ({ request }) => {
        marketNetworks.push(new URL(request.url).searchParams.get("network"));
        return HttpResponse.json({
          items: [baseMarket],
          limit: 100,
          offset: 0,
          total: 1,
        });
      }),
      http.get(borrowApiRoute("/v1/positions"), () =>
        HttpResponse.json({ ...position, network: "base" })
      )
    );
    const switchChain = vi.fn(async (_chainId: number) => {});
    const props = (
      currentChain: typeof polygon.id | typeof base.id
    ): WidgetConfigChanges => ({
      borrowEnabled: true,
      layout: "dashboard",
      externalProviders: {
        currentAddress: account,
        currentChain,
        provider: {
          ...makeWallet({ sendBorrowTransaction: vi.fn() }),
          switchChain,
        },
        supportedChainIds: [mainnet.id, base.id],
        type: "generic",
      },
    });

    const app = await mountWidget(props(polygon.id));
    await userEvent.click(app.getByText("Borrow", { exact: true }));

    await expect
      .element(
        app.getByText(
          "Switch to a supported network to view borrow markets and positions."
        )
      )
      .toBeInTheDocument();
    await app.getByRole("button", { name: "Switch network" }).click();
    await expect
      .element(app.getByTestId(`wallet-chain-${polygon.id}`))
      .not.toBeInTheDocument();
    await app.getByTestId(`wallet-chain-${base.id}`).click();

    await expect.poll(() => switchChain).toHaveBeenCalledWith(base.id);
    // The host reports the chain its wallet switched to.
    await app.update(props(base.id));
    await expect.poll(() => marketNetworks).toContain("base");
    await expect
      .element(app.getByText("Collateral", { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(app.getByRole("button", { name: "Enter amounts" }))
      .toBeInTheDocument();

    await app.unmount();
  });

  it("interrupts a pending switch when the network picker closes", async ({
    worker,
  }) => {
    worker.use(
      // The host's chain is enabled for the key but outside its own supported
      // list, so Borrow offers the in-widget network switch.
      http.get(yieldApiRoute("/v1/networks"), () =>
        HttpResponse.json([
          { id: "ethereum" },
          { id: "base" },
          { id: "polygon" },
        ])
      ),
      http.get(borrowApiRoute("/v1/integrations"), () =>
        HttpResponse.json([{ ...integration, networks: ["base"] }])
      )
    );
    // The host never finishes switching, so only closing the picker ends it.
    const switchChain = vi.fn(
      (_chainId: number) => new Promise<void>(() => {})
    );
    const app = await mountWidget({
      borrowEnabled: true,
      layout: "dashboard",
      externalProviders: {
        currentAddress: account,
        currentChain: polygon.id,
        provider: {
          ...makeWallet({ sendBorrowTransaction: vi.fn() }),
          switchChain,
        },
        supportedChainIds: [mainnet.id, base.id],
        type: "generic",
      },
    });
    await userEvent.click(app.getByText("Borrow", { exact: true }));
    const switchNetwork = app.getByRole("button", { name: "Switch network" });
    await switchNetwork.click();
    await app.getByTestId(`wallet-chain-${base.id}`).click();
    await expect.poll(() => switchChain).toHaveBeenCalledWith(base.id);
    await expect
      .element(app.getByRole("status").getByText("Confirm in wallet"))
      .toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    await expect
      .element(app.getByTestId(`wallet-chain-${base.id}`))
      .not.toBeInTheDocument();
    await expect.element(switchNetwork).toBeEnabled();

    await app.unmount();
  });
});
