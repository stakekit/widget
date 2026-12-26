/**
 * Zerion's chain picker: the host's `chain-picker` slot content, the chain
 * state the Widget reports as `yield-chain-state`, and `switchChain`
 * (spec §2, §7). The slot shows in compact Earn, compact Positions and
 * dashboard Positions, only for the Zerion profile with a connected wallet
 * whose connector can switch chains.
 */
import { avalanche, mainnet } from "viem/chains";

import { setup } from "./external-provider/setup.ts";
import type { WidgetConfig, WidgetEventDetail } from "./support/contract.ts";
import { mockWalletListFactory } from "./support/mock-connector.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";
import { waitForMs } from "./support/wait.ts";

const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";
const hostPickerText = "Host chain picker";

type ChainState = WidgetEventDetail["yield-chain-state"];

/** The host's picker, placed in the `chain-picker` slot. */
const hostChainPicker = () => {
  const picker = document.createElement("button");
  picker.type = "button";
  picker.textContent = hostPickerText;
  return picker;
};

/** Rendered by the Widget: slotted into its page, or placed by the adapter. */
const isShown = (node: HTMLElement) =>
  node.isConnected && node.checkVisibility();

/** A wallet connected to Ethereum that switches chains when asked. */
const switchingWallet = ({ canSwitch }: { readonly canSwitch: boolean }) => {
  let chainId: number = mainnet.id;
  const switches: Array<number> = [];
  const wallets = mockWalletListFactory({
    accounts: [account],
    requestFn: async ({ method, params }) => {
      switch (method) {
        case "eth_chainId":
          return chainId;
        case "eth_requestAccounts":
        case "eth_accounts":
          return [account];
        case "wallet_switchEthereumChain": {
          const [{ chainId: hexChainId }] = params as [{ chainId: string }];
          chainId = Number.parseInt(hexChainId, 16);
          switches.push(chainId);
          return null;
        }
        default:
          throw new Error(`unhandled method ${method}`);
      }
    },
    canSwitchChain: canSwitch,
  });
  return { wallets, switches };
};

const mountZerion = async (
  config: Partial<WidgetConfig>,
  { canSwitch = true }: { readonly canSwitch?: boolean } = {}
) => {
  const picker = hostChainPicker();
  const states: Array<ChainState> = [];
  const wallet = switchingWallet({ canSwitch });
  const app = await mountWidget(config, {
    wallets: wallet.wallets,
    slots: { "chain-picker": picker },
    listeners: {
      "yield-chain-state": (event) => states.push(event.detail),
    },
  });
  return { app, picker, states, switches: wallet.switches };
};

describe("Zerion chain picker", () => {
  it("shows the host's picker in compact Earn and Positions, reports chains and switches", async ({
    worker,
  }) => {
    setup(worker);
    const { app, picker, states, switches } = await mountZerion({
      variant: "zerion",
    });

    await expect
      .element(app.getByRole("button", { name: hostPickerText }))
      .toBeVisible();
    await expect.poll(() => states.at(-1)?.selectedChainId).toBe(mainnet.id);
    expect(states.at(-1)?.chainIds).toEqual(
      expect.arrayContaining([mainnet.id, avalanche.id])
    );

    await app.switchChain(avalanche.id);
    expect(switches).toEqual([avalanche.id]);
    await expect.poll(() => states.at(-1)?.selectedChainId).toBe(avalanche.id);

    // Positions is the "Manage" tab.
    await app.getByRole("tab", { name: "Manage", exact: true }).click();
    await expect
      .element(
        app.getByRole("tab", { name: "Manage", exact: true, selected: true })
      )
      .toBeVisible();
    await expect.poll(() => isShown(picker)).toBe(true);
  });

  it("shows the host's picker in dashboard Positions but not on its Earn tab", async ({
    worker,
  }) => {
    setup(worker);
    const { app, picker, states } = await mountZerion({
      variant: "zerion",
      layout: "dashboard",
    });

    // Connected: the header shows the account.
    await expect
      .element(app.getByRole("tab", { name: "Manage", exact: true }))
      .toBeVisible();
    await expect.poll(() => isShown(picker)).toBe(false);

    await app.getByRole("tab", { name: "Manage", exact: true }).click();
    await expect.poll(() => isShown(picker)).toBe(true);
    await expect.poll(() => states.at(-1)?.selectedChainId).toBe(mainnet.id);
  });

  it.for([
    { picker: "with", hasHostPicker: true },
    { picker: "without", hasHostPicker: false },
  ])(
    "opens one network dialog from the Manage tabs' pill $picker a host picker",
    async ({ hasHostPicker }, { worker }) => {
      setup(worker);
      const wallet = switchingWallet({ canSwitch: true });
      const app = await mountWidget(
        { variant: "zerion", layout: "dashboard" },
        {
          wallets: wallet.wallets,
          slots: hasHostPicker ? { "chain-picker": hostChainPicker() } : {},
        }
      );
      await app.getByRole("tab", { name: "Manage", exact: true }).click();

      await app
        .getByTestId("header")
        .getByTestId("wallet-chain-trigger")
        .click();
      await expect
        .poll(() => app.getByTestId("wallet-chain-dialog").elements().length)
        .toBe(1);
      await app.getByTestId(`wallet-chain-${avalanche.id}`).click();

      await expect.poll(() => wallet.switches).toEqual([avalanche.id]);
      await expect
        .poll(() => app.getByTestId("wallet-chain-dialog").elements().length)
        .toBe(0);
    }
  );

  it("leaves the slot empty for other Host Profiles", async ({ worker }) => {
    setup(worker);
    const { app, picker } = await mountZerion({ variant: "default" });

    await expect
      .element(app.getByRole("button", { name: "Disconnect" }))
      .toBeVisible();
    // Give a picker every chance to appear before checking it did not.
    await waitForMs(500);
    expect(isShown(picker)).toBe(false);
  });

  it("leaves the slot empty until a wallet connects", async ({ worker }) => {
    setup(worker);
    const picker = hostChainPicker();
    const app = await mountWidget(
      { variant: "zerion" },
      { slots: { "chain-picker": picker } }
    );

    await expect
      .element(app.getByRole("button", { name: "Connect wallet" }).first())
      .toBeVisible();
    await waitForMs(500);
    expect(isShown(picker)).toBe(false);
  });

  it("leaves the slot empty when the wallet cannot switch chains", async ({
    worker,
  }) => {
    setup(worker);
    const { app, picker } = await mountZerion(
      { variant: "zerion" },
      { canSwitch: false }
    );

    await expect
      .element(app.getByRole("button", { name: "Disconnect" }))
      .toBeVisible();
    await waitForMs(500);
    expect(isShown(picker)).toBe(false);
  });
});
