import { Array as EArray } from "effect";
import { numberToHex } from "viem";

import { formatRoundedPercent } from "../../../src/shared/lib/number-format.ts";
import { mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it } from "../support/test-extend.ts";
import { setup } from "./setup.ts";

describe("Deep links flow", () => {
  it("Loads app with correct yield opportunity", async ({ worker }) => {
    const {
      customConnectors,
      setUrl,
      account,
      avaxLiquidStaking,
      avaxLiquidStakingRewardRate,
      avaxNativeStaking,
      avaxNativeStakingRewardRate,
      outputToken,
    } = await setup(worker);

    setUrl({ accountId: account, yieldId: avaxLiquidStaking.id });

    const withAvaxLiquidStakingApp = await mountWidget(
      {},
      { wallets: customConnectors }
    );

    await expect
      .element(
        withAvaxLiquidStakingApp
          .getByTestId("select-opportunity")
          .getByText(outputToken.symbol)
      )
      .toBeInTheDocument();

    await expect
      .element(
        withAvaxLiquidStakingApp
          .getByText(formatRoundedPercent(avaxLiquidStakingRewardRate, "en"))
          .first()
      )
      .toBeInTheDocument();

    await withAvaxLiquidStakingApp.unmount();

    setUrl({ accountId: account, yieldId: avaxNativeStaking.id });

    const withAvaxNativeStakingApp = await mountWidget(
      {},
      { wallets: customConnectors }
    );

    await expect
      .element(withAvaxNativeStakingApp.getByText("Stake").first())
      .toBeInTheDocument();

    await expect
      .element(
        withAvaxNativeStakingApp
          .getByTestId("select-opportunity")
          .getByText(avaxNativeStaking.token.symbol)
      )
      .toBeInTheDocument();

    await expect
      .element(
        withAvaxNativeStakingApp
          .getByText(formatRoundedPercent(avaxNativeStakingRewardRate, "en"))
          .first()
      )
      .toBeInTheDocument();

    await withAvaxNativeStakingApp.unmount();
  });

  it("Works correctly with pending action query param without validator address requirement", async ({
    worker,
  }) => {
    const { customConnectors, setUrl, account, avaxLiquidStaking, requestFn } =
      await setup(worker);

    setUrl({
      accountId: account,
      yieldId: avaxLiquidStaking.id,
      pendingaction: "CLAIM_REWARDS",
    });

    const app = await mountWidget({}, { wallets: customConnectors });

    await expect
      .element(app.getByText("Claim", { exact: true }))
      .toBeInTheDocument();

    await expect
      .element(
        app.getByText("By selecting Confirm, you agree to", { exact: false })
      )
      .toBeInTheDocument();

    const confirmButton = app.getByRole("button", {
      exact: true,
      name: "Confirm",
    });

    await expect.element(confirmButton).toBeInTheDocument();

    await confirmButton.click();

    await expect
      .element(app.getByText("Confirm in wallet"))
      .toBeInTheDocument();

    await expect
      .poll(() => requestFn, { timeout: 1000 * 5 })
      .toHaveBeenCalledWith(
        {
          method: "eth_sendTransaction",
          params: expect.anything(),
        },
        undefined
      );

    expect(requestFn).toHaveBeenCalledWith(
      { method: "eth_chainId" },
      undefined
    );

    await expect
      .element(
        app.getByRole("heading", { name: /^Successfully claimed rewards/ })
      )
      .toBeInTheDocument();

    await expect
      .element(
        app.getByRole("link", { name: /^View Claim rewards transaction/u })
      )
      .toBeInTheDocument();

    await app.unmount();
  });

  it("Works correctly with pending action query param with validator address requirement", async ({
    worker,
  }) => {
    const {
      customConnectors,
      setUrl,
      account,
      avaxLiquidStaking,
      avaxLiquidStakingValidators,
    } = await setup(worker, { withValidatorAddressesRequired: true });

    setUrl({
      accountId: account,
      yieldId: avaxLiquidStaking.id,
      pendingaction: "CLAIM_REWARDS",
    });

    const app = await mountWidget({}, { wallets: customConnectors });

    await expect
      .element(app.getByText(avaxLiquidStaking.metadata.name))
      .toBeInTheDocument();

    await expect
      .element(
        app.getByTestId(
          EArray.getUnsafe(avaxLiquidStakingValidators, 0).address
        )
      )
      .toBeInTheDocument();

    await app
      .getByTestId(EArray.getUnsafe(avaxLiquidStakingValidators, 0).address)
      .click();
    await app.getByText("Submit").click();

    await expect
      .element(app.getByText("Claim", { exact: true }))
      .toBeInTheDocument();

    await expect
      .element(
        app.getByText("By selecting Confirm, you agree to", { exact: false })
      )
      .toBeInTheDocument();

    await expect
      .element(app.getByRole("button", { name: "Confirm" }))
      .toBeInTheDocument();

    await app.unmount();
  });

  it("Handles init network correctly", async ({ worker }) => {
    const { setUrl, customConnectors, requestFn, getCurrentChainId } =
      await setup(worker);

    expect(getCurrentChainId()).not.toBe(1);
    setUrl({ network: "ethereum" });

    const app = await mountWidget({}, { wallets: customConnectors });

    await expect.element(app.getByText("Ethereum")).toBeInTheDocument();

    await expect
      .poll(() => requestFn, { timeout: 1000 * 5 })
      .toHaveBeenCalledWith(
        {
          method: "wallet_switchEthereumChain",
          params: [{ chainId: numberToHex(1) }],
        },
        undefined
      );

    await app.unmount();
  });

  it("Shows the page while the wallet asks to switch, and the linked yield once it has", async ({
    worker,
  }) => {
    const {
      account,
      avaxLiquidStaking,
      outputToken,
      customConnectors,
      holdSwitch,
      requestFn,
      setCurrentChainId,
      setUrl,
    } = await setup(worker);
    setCurrentChainId(1);
    const answerSwitch = holdSwitch();
    setUrl({ accountId: account, yieldId: avaxLiquidStaking.id });

    const app = await mountWidget({}, { wallets: customConnectors });

    // Nobody answered the wallet yet: Earn works on the wallet's network.
    await expect
      .poll(() => requestFn, { timeout: 1000 * 5 })
      .toHaveBeenCalledWith(
        expect.objectContaining({ method: "wallet_switchEthereumChain" }),
        undefined
      );
    await expect
      .element(app.getByTestId("wallet-chain-trigger").getByText("Ethereum"))
      .toBeInTheDocument();
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();

    answerSwitch("approved");

    // The balance on the link's network.
    await expect
      .element(app.getByText("6.3674 AVAX", { exact: false }))
      .toBeInTheDocument();
    await expect
      .element(
        app.getByTestId("select-opportunity").getByText(outputToken.symbol)
      )
      .toBeInTheDocument();

    await app.unmount();
  });

  describe("a link to a position on another network than the wallet's", () => {
    /** The page while the wallet still asks to switch from Ethereum. */
    const askingToSwitch = async (
      worker: Parameters<typeof setup>[0],
      layout: "compact" | "dashboard"
    ) => {
      const {
        account,
        avaxLiquidStaking,
        customConnectors,
        holdSwitch,
        requestFn,
        setCurrentChainId,
        setUrl,
      } = await setup(worker);
      setCurrentChainId(1);
      const answerSwitch = holdSwitch();
      setUrl({
        accountId: account,
        balanceId: "default",
        yieldId: avaxLiquidStaking.id,
      });
      const app = await mountWidget({ layout }, { wallets: customConnectors });
      await expect
        .poll(() => requestFn, { timeout: 1000 * 5 })
        .toHaveBeenCalledWith(
          expect.objectContaining({ method: "wallet_switchEthereumChain" }),
          undefined
        );
      await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
      return {
        answerSwitch,
        app,
        position: app.getByTestId("pending-action-card-claimable"),
        requestFn,
      };
    };

    it.for(["compact", "dashboard"] as const)(
      "opens the position once the wallet has switched, in the %s layout",
      async (layout, { worker }) => {
        const { answerSwitch, app, position } = await askingToSwitch(
          worker,
          layout
        );
        await expect.element(position).not.toBeInTheDocument();

        answerSwitch("approved");

        await expect.element(position).toBeVisible();
        await app.unmount();
      }
    );

    it("stays on Earn when the switch is declined", async ({ worker }) => {
      const { answerSwitch, app, position, requestFn } = await askingToSwitch(
        worker,
        "compact"
      );

      answerSwitch("declined");
      const { mock } = requestFn;
      await expect
        .poll(() =>
          mock.calls.some(
            ([{ method }], call) =>
              method === "wallet_switchEthereumChain" &&
              mock.settledResults[call]?.type === "rejected"
          )
        )
        .toBe(true);

      await expect
        .element(app.getByRole("tab", { name: "Earn", selected: true }))
        .toBeInTheDocument();
      await expect.element(position).not.toBeInTheDocument();
      await app.unmount();
    });
  });
});
