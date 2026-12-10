/**
 * Utila hosts' wallets hold each transaction for approval: Steps tells the
 * user to approve it in the wallet (Host Profile
 * `showsPendingApprovalsNotice`, spec §7). Other hosts show no notice.
 */
import { avalanche } from "viem/chains";
import { userEvent } from "vitest/browser";

import { formatAddress } from "../../../src/shared/lib/general.ts";
import type { WidgetConfigChanges } from "../support/contract.ts";
import { mountWidget } from "../support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
} from "../support/test-extend.ts";
import { setup } from "./setup.ts";

/** The documented storage key (spec §2): Utila's terms, already accepted. */
const tosAccepted = "sk-widget@1//tosAccepted";

const notice = "Pending approvals";
const noticeBody =
  "Please open your wallet to review and securely sign the transaction";

/** Stakes from Earn up to Steps, where the wallet holds the transaction. */
const reachSteps = async (worker: TestWorker, config: WidgetConfigChanges) => {
  localStorage.setItem(tosAccepted, "true");
  const { customConnectors, account, requestFn } = await setup(worker);
  // The wallet holds the transaction: Steps stays waiting on it.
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
  const app = await mountWidget(config, { wallets: customConnectors });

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
  await userEvent.click(
    app.getByRole("button", { exact: true, name: "Stake" })
  );
  await userEvent.click(
    app.getByRole("button", { exact: true, name: "Confirm" })
  );
  await expect.element(app.getByText("Confirm in wallet")).toBeInTheDocument();

  return app;
};

describe("Pending approvals notice", () => {
  it("shows on Steps for a Utila host", async ({ worker }) => {
    const app = await reachSteps(worker, { variant: "utila" });

    await expect.element(app.getByText(notice)).toBeVisible();
    await expect.element(app.getByText(noticeBody)).toBeVisible();
  });

  it("is not shown for other hosts", async ({ worker }) => {
    const app = await reachSteps(worker, { variant: "default" });

    await expect.element(app.getByText(notice)).not.toBeInTheDocument();
  });
});
