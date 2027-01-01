import { avalanche } from "viem/chains";
import { userEvent } from "vitest/browser";

import { formatAddress } from "../../../src/shared/lib/general.ts";
import { skSelector } from "../../../src/ui/sk-attributes.ts";
import { type MountedWidget, mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it } from "../support/test-extend.ts";
import type { TestWorker } from "../support/test-extend.ts";
import { setup } from "./setup.ts";

/** A stake whose transaction the wallet is asked to sign until `sign`. */
const stakeInWallet = async (worker: TestWorker) => {
  const { customConnectors, account, requestFn } = await setup(worker);
  const signature = Promise.withResolvers<"transaction_hash">();
  requestFn.mockImplementation(async ({ method }: { method: string }) => {
    switch (method) {
      case "eth_sendTransaction":
        return signature.promise;
      case "eth_chainId":
        return avalanche.id;
      case "eth_requestAccounts":
        return [account];
      default:
        throw new Error("unhandled method");
    }
  });
  const app = await mountWidget({}, { wallets: customConnectors });
  await expect
    .element(app.getByText(formatAddress(account)))
    .toBeInTheDocument();
  await userEvent.click(app.getByTestId("number-input"));
  await userEvent.keyboard("0.1");
  await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
  await userEvent.click(
    app.getByRole("button", { exact: true, name: "Confirm" })
  );
  await expect.element(app.getByText("Confirm in wallet")).toBeInTheDocument();
  return { app, sign: () => signature.resolve("transaction_hash") };
};

/** The Layout the frame shows, and the look the theme gives it. */
const shown = (app: MountedWidget) => ({
  layout: app.frame()?.dataset.layout,
  tabsIndicator: app.root
    .querySelector(skSelector("data-sk-root"))
    ?.getAttribute("data-sk-tabs-indicator"),
});

const compact = { layout: "Compact", tabsIndicator: "underline" };
const dashboard = { layout: "Dashboard", tabsIndicator: "pill" };

/** Every look painted, once per run of equal frames, until `stop`. */
const recordShown = (app: MountedWidget) => {
  const looks: Array<ReturnType<typeof shown>> = [];
  const state = { recording: true };
  const onFrame = () => {
    const look = shown(app);
    const last = looks.at(-1);
    if (
      look.layout !== undefined &&
      (look.layout !== last?.layout ||
        look.tabsIndicator !== last.tabsIndicator)
    ) {
      looks.push(look);
    }
    if (state.recording) requestAnimationFrame(onFrame);
  };
  onFrame();
  return () => {
    state.recording = false;
    return looks;
  };
};

describe("A layout the host changes with no transaction running", () => {
  it("applies at once, the theme in the same frame", async () => {
    const app = await mountWidget();
    const stop = recordShown(app);

    await app.update({ layout: "dashboard" });
    await expect.poll(() => shown(app)).toEqual(dashboard);
    await app.update({ layout: "compact" });
    await expect.poll(() => shown(app)).toEqual(compact);

    expect(stop()).toEqual([compact, dashboard, compact]);
  });

  it("keeps the page and the way back from it", async ({ worker }) => {
    const { customConnectors, account } = await setup(worker);
    const app = await mountWidget({}, { wallets: customConnectors });
    await expect
      .element(app.getByText(formatAddress(account)))
      .toBeInTheDocument();
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    const confirm = app.getByRole("button", { exact: true, name: "Confirm" });
    await expect.element(confirm).toBeInTheDocument();

    await app.update({ layout: "dashboard" });
    await expect.poll(() => shown(app)).toEqual(dashboard);
    await expect.element(confirm).toBeInTheDocument();

    await app.update({ layout: "compact" });
    await expect.poll(() => shown(app)).toEqual(compact);
    await expect.element(confirm).toBeInTheDocument();
    await userEvent.click(app.getByRole("button", { name: "Back" }));
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
  });
});

describe("A layout the host changes while the wallet is signing", () => {
  it("applies once the user leaves the result, the rest of the update at once", async ({
    worker,
  }) => {
    const { app, sign } = await stakeInWallet(worker);

    await app.update({ layout: "dashboard", language: "fr" });

    await expect
      .element(app.getByText("Confirmer dans le portefeuille"))
      .toBeInTheDocument();
    expect(shown(app)).toEqual(compact);

    sign();
    const done = app.getByRole("button", { exact: true, name: "Terminé" });
    await expect.element(done).toBeInTheDocument();
    expect(shown(app)).toEqual(compact);

    const stop = recordShown(app);
    await userEvent.click(done);
    await expect.poll(() => shown(app)).toEqual(dashboard);
    expect(stop()).toEqual([compact, dashboard]);
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
  });

  it("applies once the user leaves through the Leave Confirmation", async ({
    worker,
  }) => {
    const { app } = await stakeInWallet(worker);

    await app.update({ layout: "dashboard" });
    await userEvent.click(app.getByRole("button", { name: "Leave" }));
    await userEvent.click(app.getByRole("button", { name: "Stay" }));
    await expect
      .element(app.getByTestId("leave-confirmation"))
      .not.toBeInTheDocument();
    await expect
      .element(app.getByText("Confirm in wallet"))
      .toBeInTheDocument();
    expect(shown(app)).toEqual(compact);

    await userEvent.click(app.getByRole("button", { name: "Leave" }));
    await userEvent.click(
      app
        .getByTestId("leave-confirmation")
        .getByRole("button", { name: "Leave" })
    );

    await expect.poll(() => shown(app)).toEqual(dashboard);
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
  });

  it("applies only the last layout the host asked for", async ({ worker }) => {
    const { app, sign } = await stakeInWallet(worker);

    await app.update({ layout: "dashboard" });
    await app.update({ layout: "compact" });
    sign();

    await expect
      .element(app.getByRole("heading", { name: /Successfully staked/ }))
      .toBeInTheDocument();
    expect(shown(app)).toEqual(compact);
  });
});
