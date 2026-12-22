import BigNumber from "bignumber.js";
import { Array as EArray } from "effect";
import { HttpResponse, http } from "msw";
import { userEvent } from "vitest/browser";

import { getYieldRewardTokens } from "../../../src/domain/earn/yield.ts";
import { formatAddress } from "../../../src/shared/lib/general.ts";
import { formatTokenAmount } from "../../../src/shared/lib/number-format.ts";
import { yieldBalanceFixture } from "../../fixtures/index.ts";
import { yieldApiRoute } from "../../mocks/api-routes.ts";
import { mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it } from "../support/test-extend.ts";
import { setup } from "./setup.ts";

describe("Staking flow", () => {
  it("shows the total annual change separately from what the new stake earns", async ({
    worker,
  }) => {
    const { customConnectors, yieldOp, account } = await setup(worker);
    worker.use(
      http.post(yieldApiRoute("/v1/yields/balances"), () =>
        HttpResponse.json({
          items: [
            {
              yieldId: yieldOp.id,
              balances: [
                yieldBalanceFixture({
                  address: account,
                  token: yieldOp.token,
                  amount: "1",
                }),
              ],
              rewardRate: { total: 0.04, rateType: "APY", components: [] },
            },
          ],
          errors: [],
        })
      )
    );
    const app = await mountWidget({}, { wallets: customConnectors });
    await expect
      .element(app.getByText(formatAddress(account)))
      .toBeInTheDocument();
    await app.getByTestId("select-opportunity").click();
    await app
      .getByTestId("select-modal__container")
      .getByTestId(/^select-opportunity__item_avalanche-avax-liquid-staking/)
      .click();
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    await expect.element(app.getByText("1.0 → 1.1 AVAX")).toBeVisible();
    await expect.element(app.getByText("0.0400 → 0.0451 AVAX")).toBeVisible();
    await expect
      .element(
        app.getByTestId("estimated-reward__yearly").getByText("0.0051 AVAX")
      )
      .toBeVisible();
    await app.unmount();
  });

  it("Works as expected", async ({ worker }) => {
    const {
      customConnectors,
      yieldOp,
      transactionConstruct,
      account,
      requestFn,
    } = await setup(worker);

    const app = await mountWidget({}, { wallets: customConnectors });

    await expect
      .element(app.getByText(formatAddress(account)))
      .toBeInTheDocument();

    await app.getByTestId("select-opportunity").click();

    const selectContainer = app.getByTestId("select-modal__container");

    await selectContainer
      .getByTestId(/^select-opportunity__item_avalanche-avax-liquid-staking/)
      .click();

    await expect
      .poll(
        () =>
          app
            .getByTestId("select-opportunity")
            .getByText(yieldOp.outputToken?.symbol ?? yieldOp.token.symbol)
            .length
      )
      .greaterThan(0);

    const stakeAmount = "0.1";

    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard(stakeAmount);

    await expect
      .element(app.getByTestId("number-input"))
      .toHaveValue(stakeAmount);

    await expect.element(app.getByText("Stake").first()).toBeInTheDocument();

    await expect
      .element(
        app.getByTestId("estimated-reward__percent").getByText("5.08%").first()
      )
      .toBeInTheDocument();

    // A new position starts at zero, not at the wallet's AVAX balance or
    // the amount of sAVAX the provider returns.
    await expect.element(app.getByText("0 → 0.1 AVAX")).toBeVisible();
    expect(app.getByText("0.1 sAVAX").query()).toBeNull();
    await expect
      .element(app.getByText("Withdrawals are currently available."))
      .toBeVisible();

    await expect
      .element(
        app
          .getByTestId("estimated-reward__yearly")
          .getByText(`0.0051 ${yieldOp.token.symbol}`)
      )
      .toBeInTheDocument();

    await expect
      .element(
        app
          .getByTestId("estimated-reward__monthly")
          .getByText(`0.0004 ${yieldOp.token.symbol}`)
      )
      .toBeInTheDocument();

    // The reward tokens the yield summary lists (its `model/` reads them
    // from the yield the same way).
    const rewardTokens = getYieldRewardTokens(yieldOp);

    await expect
      .element(app.getByText("You'll receive", { exact: false }).first())
      .toBeInTheDocument();
    await expect
      .element(
        app.getByText(`${EArray.getUnsafe(rewardTokens, 0).symbol}`).first()
      )
      .toBeInTheDocument();

    await expect.element(app.getByText("Stake").first()).toBeInTheDocument();

    await userEvent.click(app.getByText("Stake").last());

    const totalGasFee = new BigNumber(
      transactionConstruct.gasEstimate?.amount ?? 0
    );

    await expect
      .element(
        app
          .getByTestId("estimated_gas_fee")
          .getByText(
            `${formatTokenAmount(totalGasFee, "en", "up")} ${yieldOp.token.symbol}`,
            { exact: false }
          )
      )
      .toBeInTheDocument();

    // Review shows the amount with its symbol, and the rate it earns as a row.
    await expect
      .element(app.getByText(`${stakeAmount} ${yieldOp.token.symbol}`).first())
      .toBeInTheDocument();
    await expect
      .element(app.getByTestId("review-reward-rate").getByText("5.08%"))
      .toBeInTheDocument();

    await expect
      .element(
        app
          .getByTestId("estimated-reward__yearly")
          .getByText(`0.0051 ${yieldOp.token.symbol}`)
      )
      .toBeInTheDocument();

    await expect
      .element(
        app
          .getByTestId("estimated-reward__monthly")
          .getByText(`0.0004 ${yieldOp.token.symbol}`)
      )
      .toBeInTheDocument();
    // The old journey also pinned these rows' `data-rk` hooks, which the
    // element removes (spec §2).

    const confirmButton = app.getByRole("button", {
      exact: true,
      name: "Confirm",
    });

    await expect.element(confirmButton).toBeInTheDocument();

    await userEvent.click(confirmButton);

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

    await expect
      .poll(() => requestFn, { timeout: 1000 * 5 })
      .toHaveBeenCalledWith({ method: "eth_chainId" }, undefined);

    await expect
      .element(
        app.getByRole("heading", {
          name: `Successfully staked ${stakeAmount} ${yieldOp.token.symbol}`,
        })
      )
      .toBeInTheDocument();
    await expect
      .element(app.getByRole("link", { name: /^View Stake transaction/u }))
      .toBeInTheDocument();
    await app.unmount();
  });
});
