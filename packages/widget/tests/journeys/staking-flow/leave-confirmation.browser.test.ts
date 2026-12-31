import { avalanche } from "viem/chains";
import { userEvent } from "vitest/browser";

import { YieldCategory } from "../../../src/domain/earn/contract.ts";
import { formatAddress } from "../../../src/shared/lib/general.ts";
import { enableAnimations, mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it, vi } from "../support/test-extend.ts";
import { waitForMs } from "../support/wait.ts";
import { setup } from "./setup.ts";

/** Outlasts the page exit transition that used to drop the dialog. */
const pastPageExitMs = 1_000;

describe("Staking flow Leave Confirmation", () => {
  it("asks before leaving a stake open in the wallet, and ends it on Earn", async ({
    worker,
  }) => {
    const { customConnectors, account, requestFn } = await setup(worker);
    // The wallet never answers the signature request: Steps stays Signing.
    requestFn.mockImplementation(async ({ method }: { method: string }) => {
      switch (method) {
        case "eth_sendTransaction":
          return Promise.withResolvers<never>().promise;
        case "eth_chainId":
          return avalanche.id;
        case "eth_requestAccounts":
          return [account];
        default:
          throw new Error("unhandled method");
      }
    });
    const trackEvent = vi.fn<(event: string) => void>();
    const app = await mountWidget(
      {},
      {
        listeners: { "yield-track": ({ detail }) => trackEvent(detail.event) },
        wallets: customConnectors,
      }
    );
    const cancelled = () =>
      trackEvent.mock.calls.filter(
        ([event]) => event === "Action steps cancelled"
      ).length;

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
    await userEvent.click(app.getByText("Stake").last());
    await userEvent.click(
      app.getByRole("button", { exact: true, name: "Confirm" })
    );
    await expect
      .poll(() => requestFn)
      .toHaveBeenCalledWith(
        { method: "eth_sendTransaction", params: expect.anything() },
        undefined
      );

    // The wallet can still sign it, so Steps offers no Cancel.
    const leave = app.getByRole("button", { name: "Leave" });
    await userEvent.click(leave);
    expect(app.getByRole("button", { name: "Cancel" }).query()).toBeNull();
    await userEvent.click(app.getByRole("button", { name: "Stay" }));
    await expect
      .element(app.getByTestId("leave-confirmation"))
      .not.toBeInTheDocument();
    await expect
      .element(app.getByText("Confirm in wallet"))
      .toBeInTheDocument();
    expect(cancelled()).toBe(0);

    await userEvent.click(leave);
    await expect
      .element(
        app.getByText("still open in your wallet and can still be approved", {
          exact: false,
        })
      )
      .toBeInTheDocument();
    await userEvent.click(
      app
        .getByTestId("leave-confirmation")
        .getByRole("button", { name: "Leave" })
    );
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
    expect(
      app.getByRole("button", { exact: true, name: "Confirm" }).query()
    ).toBeNull();
    expect(cancelled()).toBe(0);
    expect(
      requestFn.mock.calls.filter(
        ([{ method }]) => method === "eth_sendTransaction"
      )
    ).toHaveLength(1);

    await app.unmount();
  });

  it("asks before a dashboard category tab abandons a stake the wallet is signing", async ({
    worker,
  }) => {
    enableAnimations();
    const { customConnectors, account, requestFn } = await setup(worker, {
      includeDefiYield: true,
    });
    // The wallet never answers the signature request: Steps stays Signing.
    requestFn.mockImplementation(async ({ method }: { method: string }) => {
      switch (method) {
        case "eth_sendTransaction":
          return Promise.withResolvers<never>().promise;
        case "eth_chainId":
          return avalanche.id;
        case "eth_requestAccounts":
          return [account];
        default:
          throw new Error("unhandled method");
      }
    });
    const app = await mountWidget(
      {
        layout: "dashboard",
        yieldCategoryOrder: [YieldCategory.Stake, YieldCategory.DeFi],
      },
      { wallets: customConnectors }
    );
    const tab = (label: string) => {
      const found = [
        ...app.root.querySelectorAll<HTMLElement>('[role="tab"]'),
      ].find((el) => el.textContent === label);
      if (!found) throw new Error(`Missing dashboard tab: ${label}`);
      return found;
    };
    const tabState = (label: string) =>
      tab(label).getAttribute("aria-selected") === "true"
        ? "selected"
        : "default";
    const signatureRequests = () =>
      requestFn.mock.calls.filter(
        ([{ method }]) => method === "eth_sendTransaction"
      ).length;
    const dialog = app.getByTestId("leave-confirmation");
    const steps = app.getByText("Confirm in wallet");

    await expect
      .element(app.getByText(formatAddress(account)))
      .toBeInTheDocument();
    await expect.poll(() => tabState("DeFi")).toBe("default");
    await expect.poll(() => tabState("Stake")).toBe("selected");

    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    await userEvent.click(
      app.getByRole("button", { exact: true, name: "Stake" }).last()
    );
    await userEvent.click(
      app.getByRole("button", { exact: true, name: "Confirm" })
    );
    await expect.poll(signatureRequests).toBe(1);
    await expect.element(steps).toBeInTheDocument();

    // Pressing a category asks first; the question outlasts the page exit.
    await userEvent.click(tab("DeFi"));
    await expect.element(dialog).toBeInTheDocument();
    await waitForMs(pastPageExitMs);
    expect(dialog.query()).not.toBeNull();
    expect(steps.query()).not.toBeNull();
    expect(tabState("Stake")).toBe("selected");
    expect(tabState("DeFi")).toBe("default");

    // Stay keeps the signing stake and drops the pressed category for good.
    await userEvent.click(app.getByRole("button", { name: "Stay" }));
    await expect.element(dialog).not.toBeInTheDocument();
    await waitForMs(pastPageExitMs);
    expect(dialog.query()).toBeNull();
    expect(steps.query()).not.toBeNull();
    expect(tabState("Stake")).toBe("selected");
    expect(tabState("DeFi")).toBe("default");
    expect(signatureRequests()).toBe(1);

    // A category left pending by Stay would swallow this second press.
    await userEvent.click(tab("DeFi"));
    await expect.element(dialog).toBeInTheDocument();
    await userEvent.click(app.getByRole("button", { name: "Leave" }));
    await expect.poll(() => tabState("DeFi")).toBe("selected");
    expect(tabState("Stake")).toBe("default");
    await expect.element(steps).not.toBeInTheDocument();
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
    expect(signatureRequests()).toBe(1);

    await app.unmount();
  });
});
