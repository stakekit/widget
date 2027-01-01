/**
 * A Raw External Provider: the host owns its wallet integration. It connects
 * the user, is handed the Unsigned Payload and chooses which yields can be
 * entered.
 */
import { HttpResponse, http } from "msw";
import { userEvent } from "vitest/browser";

import type { SKNetwork } from "../../../src/public-api/types.ts";
import { formatAddress } from "../../../src/shared/lib/general.ts";
import { yieldApiYieldDtoFixture } from "../../fixtures/index.ts";
import { legacyApiRoute, yieldApiRoute } from "../../mocks/api-routes.ts";
import { setup as setupStaking } from "../staking-flow/setup.ts";
import type { WidgetConfig } from "../support/contract.ts";
import { mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it, vi } from "../support/test-extend.ts";
import { setup as setupPosition } from "../trust-incentive-apy/setup.ts";

const secondAddress = "0x2222222222222222222222222222222222222222";

type RawExternalProviders = Extract<
  WidgetConfig["externalProviders"],
  { type: "raw" }
>;

const rawHost = (
  currentAddress: string,
  provider: Partial<RawExternalProviders["provider"]> = {}
): RawExternalProviders => ({
  type: "raw",
  currentAddress,
  currentNetwork: "avalanche-c",
  supportedNetworks: ["avalanche-c"],
  provider: {
    sendTransaction: async () => ({ type: "cancelled" }),
    switchNetwork: async () => {},
    ...provider,
  },
});

describe("Raw External Provider", () => {
  it("connects through the host, hands it the payload and asks it about Done", async ({
    worker,
  }) => {
    const { account, transactionConstruct, yieldOp } =
      await setupStaking(worker);
    const sendTransaction = vi.fn<
      RawExternalProviders["provider"]["sendTransaction"]
    >(async () => ({ type: "success", txHash: "transaction_hash" }));
    const connect = vi.fn(async () => {
      await app.update({
        externalProviders: rawHost(account, { connect, sendTransaction }),
      });
    });
    const done = vi.fn((event: Event) => event.preventDefault());
    const app = await mountWidget(
      { externalProviders: rawHost("", { connect, sendTransaction }) },
      { listeners: { "yield-done": done } }
    );

    await app.getByRole("button", { name: "Connect wallet" }).last().click();
    await expect.poll(() => connect).toHaveBeenCalledOnce();

    await app.getByTestId("select-opportunity").click();
    await app
      .getByTestId("select-modal__container")
      .getByTestId(/^select-opportunity__item_avalanche-avax-liquid-staking/)
      .click();
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    await expect.element(app.getByTestId("number-input")).toHaveValue("0.1");
    await userEvent.click(app.getByText("Stake").last());
    await userEvent.click(
      app.getByRole("button", { exact: true, name: "Confirm" })
    );

    const complete = app.getByRole("heading", {
      name: "Successfully staked 0.1 AVAX",
    });
    await expect.element(complete, { timeout: 10_000 }).toBeInTheDocument();
    expect(sendTransaction).toHaveBeenCalledOnce();
    expect(sendTransaction.mock.calls[0]).toEqual([
      {
        network: "avalanche-c",
        unsignedTransaction: transactionConstruct.unsignedTransaction,
      },
      expect.objectContaining({ yieldId: yieldOp.id }),
    ]);

    // The host leaves the page itself: the flow stays where it is.
    const button = app.getByRole("button", { name: "Done", exact: true });
    await button.click();
    await expect.poll(() => done).toHaveBeenCalledOnce();
    await expect.element(complete).toBeInTheDocument();

    done.mockImplementation(() => {});
    await button.click();
    await expect
      .element(app.getByTestId("select-opportunity"))
      .toBeInTheDocument();
    expect(done).toHaveBeenCalledTimes(2);
  });

  it("lets the user leave a request it never answers, and starts no second one", async ({
    worker,
  }) => {
    const { account } = await setupStaking(worker);
    const sendTransaction = vi.fn(() => new Promise<never>(() => {}));
    const app = await mountWidget({
      externalProviders: rawHost(account, { sendTransaction }),
    });
    const stake = async () => {
      await app.getByTestId("number-input").fill("0.1");
      await userEvent.click(app.getByText("Stake").last());
    };
    const confirm = app.getByRole("button", { exact: true, name: "Confirm" });
    const leave = app.getByRole("button", { exact: true, name: "Leave" });
    await stake();
    await confirm.click();
    await expect.poll(() => sendTransaction).toHaveBeenCalledOnce();

    await leave.click();
    await app
      .getByRole("alertdialog")
      .getByRole("button", { name: "Leave" })
      .click();
    // Back on Earn: the same stake again waits for the first one's answer.
    await stake();
    await expect
      .element(
        app
          .getByText("hasn’t answered your last request", { exact: false })
          .first()
      )
      .toBeVisible();
    await expect.element(confirm).toBeDisabled();
    expect(sendTransaction).toHaveBeenCalledOnce();
  });

  it("offers no connect action without connect", async ({ worker }) => {
    await setupStaking(worker);
    const app = await mountWidget({ externalProviders: rawHost("") });

    await expect
      .element(app.getByTestId("select-opportunity"))
      .toBeInTheDocument();
    expect(app.getByRole("button", { name: "Connect wallet" }).query()).toBe(
      null
    );
  });

  it("leaves a yield it closes out of Earn, and still exits its position", async ({
    worker,
  }) => {
    const { account, yieldId } = await setupPosition(worker, {
      editableAmounts: true,
    });
    const externalProviders = rawHost(account);
    const app = await mountWidget({
      layout: "dashboard",
      externalProviders: { ...externalProviders, enterableYieldIds: [] },
    });
    await expect.element(app.getByTestId("earn-no-yields")).toBeVisible();

    await app.getByRole("tab", { name: "Manage" }).click();
    await app.getByText("Trust USDA Earn").first().click();
    await expect.element(app.getByTestId("position-summary")).toBeVisible();
    await userEvent.click(app.getByRole("textbox", { name: "Amount" }));
    await userEvent.keyboard("1");
    await expect
      .element(app.getByRole("button", { name: "Withdraw", exact: true }))
      .toBeEnabled();
    expect(app.getByRole("tab", { name: "Deposit" }).query()).toBeNull();

    // The host opens it again while the widget is mounted.
    await app.update({
      externalProviders: { ...externalProviders, enterableYieldIds: [yieldId] },
    });
    await expect
      .element(app.getByRole("tab", { name: "Deposit" }))
      .toBeVisible();
    await app.getByRole("button", { name: "Back" }).click();
    await app.getByRole("tab", { name: "DeFi", exact: true }).click();
    await expect.element(app.getByTestId("select-token")).toBeVisible();
    await expect
      .element(app.getByTestId("earn-no-yields"))
      .not.toBeInTheDocument();
  });

  it("opens the position a link to a yield it closes is held in", async ({
    worker,
  }) => {
    const { account, setUrl, yieldId } = await setupPosition(worker, {
      editableAmounts: true,
    });
    setUrl({ accountId: account, yieldId });
    const app = await mountWidget({
      externalProviders: { ...rawHost(account), enterableYieldIds: [] },
    });

    await expect.element(app.getByTestId("position-summary")).toBeVisible();
    await expect
      .element(app.getByRole("textbox", { name: "Amount" }))
      .toBeVisible();
    expect(app.getByRole("tab", { name: "Deposit" }).query()).toBeNull();
  });

  it("follows the host to another account on the network it switches to", async ({
    worker,
  }) => {
    const { id, token } = yieldApiYieldDtoFixture();
    const onAvalanche = { ...token, network: "avalanche-c" as const };
    worker.use(
      http.get(yieldApiRoute("/v1/networks"), () =>
        HttpResponse.json([{ id: "ethereum" }, { id: "avalanche-c" }])
      ),
      http.get(legacyApiRoute("/v1/tokens"), ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get("network") === "avalanche-c"
            ? [{ availableYields: [id], token: onAvalanche }]
            : []
        )
      ),
      http.get(yieldApiRoute("/v1/yields"), () =>
        HttpResponse.json({
          items: [
            yieldApiYieldDtoFixture({
              network: "avalanche-c",
              token: onAvalanche,
            }),
          ],
          limit: 1,
          offset: 0,
          total: 1,
        })
      )
    );
    const wallet: RawExternalProviders = {
      ...rawHost("0x1111111111111111111111111111111111111111"),
      currentNetwork: "ethereum",
      supportedNetworks: ["ethereum", "avalanche-c"],
    };
    const switchNetwork = vi.fn(async (network: SKNetwork) => {
      await app.update({
        externalProviders: {
          ...externalProviders,
          currentNetwork: network,
          currentAddress: secondAddress,
        },
      });
    });
    const externalProviders = {
      ...wallet,
      provider: { ...wallet.provider, switchNetwork },
    };
    const app = await mountWidget({ externalProviders });

    await app
      .getByTestId("earn-no-yields")
      .getByRole("button", { name: "Switch network" })
      .click();
    await expect
      .element(app.getByText(formatAddress(secondAddress)).first())
      .toBeVisible();
    await expect.element(app.getByTestId("select-token")).toBeVisible();
    expect(switchNetwork.mock.calls).toEqual([["avalanche-c"]]);
  });
});
