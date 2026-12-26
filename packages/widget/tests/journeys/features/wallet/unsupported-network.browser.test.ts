/**
 * A wallet on a network the project does not enable: the header keeps its
 * controls, and Earn, Manage and Activity lead back to a supported network
 * the way the wallet allows.
 */
import { HttpResponse, http } from "msw";
import { avalanche, mainnet, polygon } from "viem/chains";
import { onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";

import { skSelector } from "../../../../src/ui/sk-attributes.ts";
import { yieldApiRoute } from "../../../mocks/api-routes.ts";
import { setup } from "../../external-provider/setup.ts";
import type { WidgetConfigChanges } from "../../support/contract.ts";
import { focusedElement } from "../../support/focus.ts";
import { mockWalletListFactory } from "../../support/mock-connector.ts";
import {
  enableAnimations,
  type MountedWidget,
  mountWidget,
} from "../../support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
  vi,
} from "../../support/test-extend.ts";

const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";
/** zkSync Era: no test project enables it. */
const unsupportedChainId = 324;

const layouts = [
  ["Compact", "compact"],
  ["Dashboard", "dashboard"],
] as const;

/** The networks the API enables, in place of the setup's. */
const enableNetworks = (
  worker: TestWorker,
  networks: ReadonlyArray<string>
) => {
  setup(worker);
  worker.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json(networks.map((id) => ({ id })))
    )
  );
};

/** An authorized wallet on a chain the Widget does not know. */
const unsupportedWallet = ({
  authorized = true,
  canSwitch = true,
  onSwitch = async () => {},
}: {
  /** Whether the wallet reconnects as the Widget mounts. */
  readonly authorized?: boolean;
  readonly canSwitch?: boolean;
  /** The wallet's answer to a switch: it moves once this resolves. */
  readonly onSwitch?: (chainId: number) => Promise<void>;
} = {}) => {
  let chainId = unsupportedChainId;
  const switchChain = vi.fn(onSwitch);
  const wallets = mockWalletListFactory({
    accounts: [account],
    canSwitchChain: canSwitch,
    connectorParams: { isAuthorized: async () => authorized },
    requestFn: async ({ method, params }) => {
      switch (method) {
        case "eth_chainId":
          return chainId;
        case "eth_requestAccounts":
        case "eth_accounts":
          return [account];
        case "wallet_switchEthereumChain": {
          const [{ chainId: hexChainId }] = params as [{ chainId: string }];
          const next = Number.parseInt(hexChainId, 16);
          await switchChain(next);
          chainId = next;
          return null;
        }
        default:
          throw new Error(`unhandled method ${method}`);
      }
    },
  });
  return { wallets, switchChain };
};

/** A host wallet on Polygon, which the host's own networks leave out. */
const hostWallet = (
  switchChain: (chainId: number) => Promise<void> = async () => {}
) =>
  ({
    type: "generic",
    currentAddress: account,
    currentChain: polygon.id,
    supportedChainIds: [mainnet.id, avalanche.id],
    provider: {
      switchChain,
      signMessage: async () =>
        ({ type: "success", signature: "signature" }) as const,
      sendTransaction: async () =>
        ({ type: "success", txHash: "hash" }) as const,
    },
  }) satisfies WidgetConfigChanges["externalProviders"];

const button = (app: MountedWidget, name: string) =>
  app.getByRole("button", { name, exact: true });

const networkPill = (app: MountedWidget) =>
  app.getByTestId("wallet-chain-trigger");
const accountPill = (app: MountedWidget) =>
  app.getByTestId("wallet-account-trigger");
const networkDialog = () => page.getByTestId("wallet-chain-dialog");

/** The wallet continues as any connected one: nothing asks to connect. */
const expectConnectedTo = async (app: MountedWidget, network: string) => {
  await expect.element(networkPill(app)).toHaveTextContent(network);
  await expect.element(button(app, "Switch network")).not.toBeInTheDocument();
  await expect.element(button(app, "Connect wallet")).not.toBeInTheDocument();
};

describe.for(layouts)("Unsupported network in the %s Layout", ([, layout]) => {
  it("keeps the header's controls and opens the network picker from Earn's button", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const { wallets, switchChain } = unsupportedWallet();
    const app = await mountWidget({ layout }, { wallets });

    await expect
      .element(networkPill(app))
      .toHaveTextContent("Unsupported network");
    await expect.element(accountPill(app)).toHaveAccessibleName("0xB6…B2F7");
    await expect.element(button(app, "Connect wallet")).not.toBeInTheDocument();

    await button(app, "Switch network").click();
    expect(switchChain).not.toHaveBeenCalled();
    await networkDialog().getByTestId(`wallet-chain-${avalanche.id}`).click();

    await expect.poll(() => switchChain).toHaveBeenCalledWith(avalanche.id);
    await expect.element(networkDialog()).not.toBeInTheDocument();
    await expectConnectedTo(app, "Avalanche");
  });

  it("switches from the header's picker, which can also disconnect", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const { wallets } = unsupportedWallet();
    const app = await mountWidget({ layout }, { wallets });

    await networkPill(app).click();
    await expect
      .element(
        networkDialog().getByText("Switch to a supported network to continue.")
      )
      .toBeVisible();
    await expect
      .element(networkDialog().getByRole("button", { name: "Disconnect" }))
      .toBeVisible();
    await networkDialog().getByTestId(`wallet-chain-${mainnet.id}`).click();
    await expect.element(networkDialog()).not.toBeInTheDocument();
    await expectConnectedTo(app, "Ethereum");
  });

  it("disconnects from the header's picker", async ({ worker }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const { wallets } = unsupportedWallet();
    const app = await mountWidget({ layout }, { wallets });

    await networkPill(app).click();
    await networkDialog().getByRole("button", { name: "Disconnect" }).click();

    await expect.element(button(app, "Connect wallet")).toBeVisible();
    await expect.element(networkPill(app)).not.toBeInTheDocument();
    await expect.element(accountPill(app)).not.toBeInTheDocument();
  });

  it("switches straight to the only network, and says when the switch failed", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum"]);
    const answer = Promise.withResolvers<void>();
    let declined = false;
    const { wallets, switchChain } = unsupportedWallet({
      onSwitch: () => {
        if (declined) return Promise.resolve();
        declined = true;
        return answer.promise;
      },
    });
    const app = await mountWidget({ layout }, { wallets });

    const action = button(app, "Switch network");
    await action.click();
    await expect.poll(() => switchChain).toHaveBeenCalledWith(mainnet.id);
    await expect.element(networkDialog()).not.toBeInTheDocument();
    await expect
      .poll(() => action.query()?.getAttribute("aria-busy"))
      .toBe("true");

    answer.reject(new Error("declined"));
    await expect
      .element(
        app.getByText(
          "The network was not switched. Try again or switch networks in your wallet."
        )
      )
      .toBeVisible();

    await action.click();
    await expectConnectedTo(app, "Ethereum");
  });

  it("names the networks to choose in a wallet that cannot switch", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const { wallets } = unsupportedWallet({ canSwitch: false });
    const app = await mountWidget({ layout }, { wallets });
    const manual = "Switch your wallet to Ethereum, Avalanche to continue.";

    await expect.element(app.getByText(manual)).toBeVisible();
    await expect.element(button(app, "Switch network")).not.toBeInTheDocument();
    await expect.element(button(app, "Connect wallet")).not.toBeInTheDocument();

    await networkPill(app).click();
    await expect.element(networkDialog().getByText(manual)).toBeVisible();
    expect(networkDialog().getByRole("option").elements()).toEqual([]);
    await expect
      .element(networkDialog().getByRole("button", { name: "Disconnect" }))
      .toBeVisible();
  });

  it("says when the wallet offers no supported network", async ({ worker }) => {
    enableNetworks(worker, ["solana"]);
    const { wallets } = unsupportedWallet();
    const app = await mountWidget({ layout }, { wallets });
    const unavailable =
      "This wallet has no network supported here. Connect a different wallet.";

    await expect.element(app.getByText(unavailable)).toBeVisible();
    await expect.element(button(app, "Switch network")).not.toBeInTheDocument();
    await networkPill(app).click();
    await networkDialog().getByRole("button", { name: "Disconnect" }).click();
    await expect.element(button(app, "Connect wallet")).toBeVisible();
  });

  it("offers the switch in Manage and Activity", async ({ worker }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const { wallets } = unsupportedWallet();
    const app = await mountWidget({ layout }, { wallets });

    for (const tab of ["Activity", "Manage"]) {
      await app.getByRole("tab", { name: tab, exact: true }).click();
      const state = app.getByTestId("unsupported-network");
      await expect.element(state).toBeVisible();
      await expect
        .element(state.getByRole("heading", { name: "Unsupported network" }))
        .toBeVisible();
      await expect
        .element(button(app, "Connect wallet"))
        .not.toBeInTheDocument();
      await expect
        .element(state.getByRole("button", { name: "Switch network" }))
        .toBeVisible();
    }
    await button(app, "Switch network").click();
    await networkDialog().getByTestId(`wallet-chain-${mainnet.id}`).click();
    await expect
      .element(app.getByTestId("unsupported-network"))
      .not.toBeInTheDocument();
    await expectConnectedTo(app, "Ethereum");
  });

  it("offers a host wallet the switch and never a disconnect", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c", "polygon"]);
    const externalProviders = hostWallet();
    const app = await mountWidget({ layout, externalProviders });

    await expect
      .element(networkPill(app))
      .toHaveTextContent("Unsupported network");
    await expect.element(button(app, "Disconnect")).not.toBeInTheDocument();
    await accountPill(app).click();
    const accountDialog = page.getByTestId("wallet-account-dialog");
    await expect
      .element(accountDialog.getByText("Unsupported network"))
      .toBeVisible();
    await expect
      .element(accountDialog.getByText("Disconnect"))
      .not.toBeInTheDocument();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    onTestFinished(() => writeText.mockRestore());
    await accountDialog.getByTestId("wallet-account-copy").click();
    await expect.poll(() => writeText).toHaveBeenCalledWith(account);
    await accountDialog
      .getByRole("button", { name: "Close", exact: true })
      .click();

    await networkPill(app).click();
    await expect
      .element(networkDialog().getByTestId(`wallet-chain-${mainnet.id}`))
      .toBeVisible();
    await expect
      .element(networkDialog().getByText("Disconnect"))
      .not.toBeInTheDocument();
    await networkDialog()
      .getByRole("button", { name: "Close", exact: true })
      .click();

    await button(app, "Switch network").click();
    await networkDialog().getByTestId(`wallet-chain-${mainnet.id}`).click();
    await app.update({
      externalProviders: { ...externalProviders, currentChain: mainnet.id },
    });
    await expectConnectedTo(app, "Ethereum");
  });

  it("follows a host wallet to another account on a chain the Widget does not know", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const wallet = { ...hostWallet(), currentChain: mainnet.id };
    const events: Array<string> = [];
    const app = await mountWidget(
      { layout, externalProviders: wallet },
      {
        listeners: {
          "yield-config-error": ({ type }) => events.push(type),
          "yield-track": ({ detail }) => {
            if (detail.event === "Connected wallet") {
              events.push(detail.properties.address);
            }
          },
        },
      }
    );
    await expectConnectedTo(app, "Ethereum");

    const otherAccount = "0x1111111111111111111111111111111111112222";
    const elsewhere = {
      ...wallet,
      currentAddress: otherAccount,
      currentChain: unsupportedChainId,
    };
    await app.update({ externalProviders: elsewhere });

    await expect
      .element(networkPill(app))
      .toHaveTextContent("Unsupported network");
    await expect.element(accountPill(app)).toHaveAccessibleName("0x11…2222");
    await expect.element(button(app, "Switch network")).toBeVisible();
    // Never the new account on the last chain.
    expect(events).toEqual([account]);

    await app.update({
      externalProviders: { ...elsewhere, currentChain: mainnet.id },
    });
    await expectConnectedTo(app, "Ethereum");
    await expect.element(accountPill(app)).toHaveAccessibleName("0x11…2222");
  });

  it("leaves the network control out with hideChainSelector and keeps Earn's button", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum"]);
    const { wallets, switchChain } = unsupportedWallet();
    const app = await mountWidget(
      { layout, hideChainSelector: true },
      { wallets }
    );

    await expect.element(accountPill(app)).toBeVisible();
    await expect.element(networkPill(app)).not.toBeInTheDocument();
    await button(app, "Switch network").click();
    await expect.poll(() => switchChain).toHaveBeenCalledWith(mainnet.id);
    await expect.element(button(app, "Switch network")).not.toBeInTheDocument();
    await expect.element(button(app, "Connect wallet")).not.toBeInTheDocument();
  });

  it("moves keyboard focus into the page as the wallet connects", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const { wallets } = unsupportedWallet({ authorized: false });
    const app = await mountWidget({ layout }, { wallets });
    const connect = button(app, "Connect wallet");
    await expect.element(connect).toBeVisible();
    connect.element().focus();
    await userEvent.keyboard("{Enter}");
    const picker = page.getByTestId("wallet-connect-dialog");
    const wallet = picker.getByRole("button", { name: "Mock Connector" });
    await expect.element(wallet).toBeVisible();
    wallet.element().focus();
    await userEvent.keyboard("{Enter}");

    const action = button(app, "Switch network");
    await expect.element(action).toBeVisible();
    await expect.element(picker).not.toBeInTheDocument();
    await expect
      .poll(() => focusedElement()?.contains(action.element()))
      .toBe(true);
    expect(
      focusedElement()?.closest(skSelector("data-sk-frame"))
    ).not.toBeNull();
  });

  it("offers the switch when the wallet already connected is chosen again", async ({
    worker,
  }) => {
    enableNetworks(worker, ["ethereum", "avalanche-c"]);
    const { wallets } = unsupportedWallet({ authorized: false });
    enableAnimations();
    const app = await mountWidget({ layout }, { wallets });
    await button(app, "Connect wallet").click();
    const row = button(app, "Mock Connector");
    await expect.element(row).toBeVisible();
    const pressed = row.element() as HTMLElement;
    const picker = page.getByTestId("wallet-connect-dialog").element();
    const animations = () => picker.getAnimations({ subtree: true });
    // Fully open, the picker animates away rather than going at once.
    await expect
      .poll(
        () => animations().length + 1 - Number(getComputedStyle(picker).opacity)
      )
      .toBe(0);

    // The wallet connects at once, and a second press lands on its row while
    // the picker is still animating away: hold it there.
    pressed.click();
    await expect
      .poll(() => animations().length, { interval: 10 })
      .toBeGreaterThan(0);
    const closing = animations();
    for (const animation of closing) animation.pause();
    await expect.element(networkPill(app)).toBeInTheDocument();
    expect(pressed.isConnected).toBe(true);
    pressed.click();
    for (const animation of closing) animation.play();

    await expect
      .element(networkDialog().getByTestId(`wallet-chain-${mainnet.id}`))
      .toBeVisible();
    await expect
      .element(page.getByTestId("wallet-connect-dialog"))
      .not.toBeInTheDocument();
    await networkDialog().getByTestId(`wallet-chain-${mainnet.id}`).click();
    await expectConnectedTo(app, "Ethereum");
  });
});

it("keeps the Dashboard's controls hidden and Earn's button as the way back", async ({
  worker,
}) => {
  enableNetworks(worker, ["ethereum", "avalanche-c"]);
  const { wallets } = unsupportedWallet();
  const app = await mountWidget(
    { layout: "dashboard", hideAccountAndChainSelector: true },
    { wallets }
  );

  await button(app, "Switch network").click();
  await expect.element(networkPill(app)).not.toBeInTheDocument();
  await expect.element(accountPill(app)).not.toBeInTheDocument();
  await networkDialog().getByTestId(`wallet-chain-${mainnet.id}`).click();
  await expect.element(button(app, "Switch network")).not.toBeInTheDocument();
  await expect.element(button(app, "Connect wallet")).not.toBeInTheDocument();
});

it.for(["Earn", "Manage", "Activity"] as const)(
  "lets a wallet with no supported network disconnect from %s while the header hides its controls",
  async (tab, { worker }) => {
    enableNetworks(worker, ["solana"]);
    const { wallets } = unsupportedWallet();
    const app = await mountWidget(
      {
        layout: "dashboard",
        yieldGrouping: "flat",
        hideAccountAndChainSelector: true,
      },
      { wallets }
    );
    await app.getByRole("tab", { name: tab, exact: true }).click();
    await expect
      .element(
        app.getByText(
          "This wallet has no network supported here. Connect a different wallet."
        )
      )
      .toBeVisible();

    await button(app, "Disconnect").click();
    await button(app, "Connect wallet").click();
    await expect
      .element(page.getByTestId("wallet-connect-dialog"))
      .toBeVisible();
  }
);

it("keeps Zerion's pills and picker hidden and Earn's button as the way back", async ({
  worker,
}) => {
  enableNetworks(worker, ["ethereum"]);
  const picker = document.createElement("button");
  picker.textContent = "Host chain picker";
  const { wallets } = unsupportedWallet();
  const app = await mountWidget(
    { variant: "zerion" },
    { wallets, slots: { "chain-picker": picker } }
  );

  const action = button(app, "Switch network");
  await expect.element(action).toBeVisible();
  await expect.element(networkPill(app)).not.toBeInTheDocument();
  await expect.element(accountPill(app)).not.toBeInTheDocument();
  expect(picker.checkVisibility()).toBe(false);

  await action.click();
  await expect.poll(() => picker.checkVisibility()).toBe(true);
  await expect.element(action).not.toBeInTheDocument();
});
