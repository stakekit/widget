import { HttpResponse, http } from "msw";
import { avalanche, mainnet, sepolia } from "viem/chains";
import { page, server, userEvent } from "vitest/browser";

import type { SupportedSKChainIds } from "../../../../src/domain/wallet/chain-ids.ts";
import {
  solana,
  ton,
} from "../../../../src/services/wallet/internal/adapters/configured-chains.ts";
import { skSelector } from "../../../../src/ui/sk-attributes.ts";
import { legacyApiRoute, yieldApiRoute } from "../../../mocks/api-routes.ts";
import type { network } from "../../../mocks/network.ts";
import { setup } from "../../external-provider/setup.ts";
import type { WidgetConfig } from "../../support/contract.ts";
import { focusedElement } from "../../support/focus.ts";
import { mockWalletListFactory } from "../../support/mock-connector.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import { expect, it, vi } from "../../support/test-extend.ts";

// The "wallet connection picker" tests of the old file render the picker
// component, not the Widget; they stay with the wallet port (14).

/** Restores the viewport the browser test project configures. */
const restoreViewport = () => {
  const { width, height } = server.config.browser.viewport;
  return page.viewport(width, height);
};

/** Opens the network picker of a generic wallet connected to Ethereum. */
const openNetworkPicker = async ({
  api,
  supportedChainIds,
  switchChain = async () => {},
  layout,
  networks,
}: {
  readonly api: typeof network;
  readonly supportedChainIds: ReadonlyArray<SupportedSKChainIds>;
  readonly switchChain?: (chainId: number) => Promise<void>;
  readonly layout?: WidgetConfig["layout"];
  /** The networks the API enables, in place of the setup's. */
  readonly networks?: ReadonlyArray<string>;
}) => {
  setup(api);
  if (networks !== undefined) {
    api.use(
      http.get(yieldApiRoute("/v1/networks"), () =>
        HttpResponse.json(networks.map((id) => ({ id })))
      )
    );
  }
  const app = await mountWidget({
    layout,
    externalProviders: {
      type: "generic",
      currentAddress: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
      supportedChainIds: [...supportedChainIds],
      provider: {
        switchChain,
        signMessage: async () =>
          ({ type: "success", signature: "signature" }) as const,
        sendTransaction: async () =>
          ({ type: "success", txHash: "hash" }) as const,
      },
    },
  });
  await app.getByRole("button", { name: "Ethereum", exact: true }).click();
  const dialog = page.getByTestId("wallet-chain-dialog");
  await expect.element(dialog).toBeVisible();
  const search = dialog.getByRole("combobox", {
    name: "Search networks",
    exact: true,
  });
  return { app, dialog, search } as const;
};

it("keeps every chain reachable by keyboard inside a short viewport", async ({
  worker,
}) => {
  const switchChain = vi.fn(async (_chainId: number) => {});
  await page.viewport(420, 240);

  try {
    const { app, dialog, search } = await openNetworkPicker({
      api: worker,
      supportedChainIds: [mainnet.id, avalanche.id, solana.id, ton.id],
      switchChain,
    });
    await expect
      .poll(() => {
        const bounds = dialog.element().getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= window.innerHeight;
      })
      .toBe(true);

    // The arrow keys move from the connected network through the rest.
    await expect.element(search).toHaveFocus();
    for (const chainId of [avalanche.id, solana.id, ton.id]) {
      await userEvent.keyboard("[ArrowDown]");
      const choice = app.getByTestId(`wallet-chain-${chainId}`);
      await expect
        .element(search)
        .toHaveAttribute("aria-activedescendant", choice.element().id);
      await expect
        .poll(() => {
          const bounds = choice.element().getBoundingClientRect();
          return bounds.top >= 0 && bounds.bottom <= window.innerHeight;
        })
        .toBe(true);
    }

    await userEvent.keyboard("[Enter]");
    await expect.poll(() => switchChain).toHaveBeenCalledWith(ton.id);
    await expect.element(dialog).not.toBeInTheDocument();
  } finally {
    await restoreViewport();
  }
});

it("lists networks in compact rows and marks the connected one without a chip", async ({
  worker,
}) => {
  const { dialog, search } = await openNetworkPicker({
    api: worker,
    supportedChainIds: [mainnet.id, avalanche.id],
  });
  const current = dialog.getByTestId(`wallet-chain-${mainnet.id}`);
  const other = dialog.getByTestId(`wallet-chain-${avalanche.id}`);
  await expect.element(current).toBeVisible();

  // Focus starts in the search field, so the close button shows no ring.
  await expect.element(search).toHaveFocus();
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  expect(getComputedStyle(close.element()).outlineStyle).toBe("none");

  await expect.element(current).toHaveAttribute("aria-selected", "true");
  await expect.element(other).toHaveAttribute("aria-selected", "false");
  await expect
    .element(dialog.getByText("Connected", { exact: true }))
    .not.toBeInTheDocument();
  const heights = [current, other].map(
    (row) => row.element().getBoundingClientRect().height
  );
  for (const height of heights) expect(height).toBeLessThanOrEqual(40);
  expect(heights[0]).toBe(heights[1]);
  // The connected network is tinted; others tint on hover only.
  expect(getComputedStyle(current.element()).backgroundColor).not.toBe(
    "rgba(0, 0, 0, 0)"
  );
  expect(getComputedStyle(other.element()).backgroundColor).toBe(
    "rgba(0, 0, 0, 0)"
  );

  // Each row starts on the title's edge, inside the dialog's padding.
  const edge = dialog
    .getByRole("heading", { name: "Switch networks", exact: true })
    .element()
    .getBoundingClientRect().left;
  for (const row of [current, other]) {
    const box = row.element().getBoundingClientRect();
    const icon = row.element().firstElementChild?.getBoundingClientRect();
    expect(icon?.width).toBe(24);
    expect(Math.abs(box.left - edge)).toBeLessThanOrEqual(1);
  }
  await close.click();
  await expect.element(dialog).not.toBeInTheDocument();
});

it("lists the connected network first, then the networks, then the testnets", async ({
  worker,
}) => {
  const { dialog } = await openNetworkPicker({
    api: worker,
    supportedChainIds: [avalanche.id, sepolia.id, mainnet.id],
    networks: ["ethereum", "avalanche-c", "ethereum-sepolia"],
  });
  await expect
    .element(dialog.getByTestId(`wallet-chain-${sepolia.id}`))
    .toBeInTheDocument();
  const options = dialog.getByRole("option").elements();
  expect(options.map((option) => option.getAttribute("data-testid"))).toEqual(
    [mainnet.id, avalanche.id, sepolia.id].map((id) => `wallet-chain-${id}`)
  );
  const [current, network, testnet] = options;
  expect(current).toHaveAccessibleDescription("Current");
  expect(network).toHaveAccessibleDescription("Networks");
  expect(testnet).toHaveAccessibleDescription("Testnets");
});

it("filters networks by name and switches to the one Enter chooses", async ({
  worker,
}) => {
  const switchChain = vi.fn(async (_chainId: number) => {});
  const { dialog, search } = await openNetworkPicker({
    api: worker,
    supportedChainIds: [mainnet.id, avalanche.id, solana.id],
    switchChain,
  });
  await userEvent.type(search, "zzz");
  // Shown in place of the list, and announced from the search field's status.
  await expect
    .element(dialog.getByRole("status"))
    .toHaveTextContent("No networks found");
  expect(dialog.getByRole("option").elements()).toEqual([]);

  await userEvent.clear(search);
  await userEvent.type(search, "aval");
  await expect
    .poll(() =>
      dialog
        .getByRole("option")
        .elements()
        .map((option) => option.getAttribute("data-testid"))
    )
    .toEqual([`wallet-chain-${avalanche.id}`]);

  await userEvent.keyboard("[ArrowDown][Enter]");
  await expect.poll(() => switchChain).toHaveBeenCalledWith(avalanche.id);
});

it("narrows the Dashboard's network picker to 400px", async ({ worker }) => {
  const { dialog } = await openNetworkPicker({
    api: worker,
    supportedChainIds: [mainnet.id, avalanche.id],
    layout: "dashboard",
  });
  expect(dialog.element().getBoundingClientRect().width).toBeLessThanOrEqual(
    400
  );
});

it("copies the full account address and clears copied feedback", async ({
  worker,
}) => {
  setup(worker);
  const address = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";
  const writeText = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockResolvedValue(undefined);

  try {
    const app = await mountWidget({
      externalProviders: {
        type: "generic",
        currentAddress: address,
        supportedChainIds: [mainnet.id],
        provider: {
          switchChain: async () => {},
          signMessage: async () =>
            ({ type: "success", signature: "signature" }) as const,
          sendTransaction: async () =>
            ({ type: "success", txHash: "hash" }) as const,
        },
      },
    });
    await app.getByRole("button", { name: "0xB6…B2F7", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Account", exact: true });
    const copy = dialog.getByTestId("wallet-account-copy");
    await expect.element(copy).toHaveAccessibleName("Copy address");
    // The host signs for the user: no wallet the user picked to name.
    await expect
      .element(dialog.getByText("Connected to Ethereum", { exact: true }))
      .toBeVisible();
    await expect
      .element(dialog.getByText("External Provider", { exact: true }))
      .not.toBeInTheDocument();

    await copy.click();

    await expect.poll(() => writeText).toHaveBeenCalledWith(address);
    // Shown beside the address, as well as announced; then cleared.
    const copied = dialog.getByText("Copied!", { exact: true }).first();
    await expect.element(copied).toBeVisible();
    expect(copied.element().getBoundingClientRect().width).toBeGreaterThan(1);
    await expect.element(copy).toHaveAccessibleName("Copy address");
    await expect.element(copied).not.toBeInTheDocument();
  } finally {
    writeText.mockRestore();
  }
});

const accountAddress = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";

/** Renders a connected mock wallet holding 1.5 ETH on Ethereum. */
const renderAccountDialog = async (
  api: typeof network,
  language: "en" | "fr" = "en"
) => {
  setup(api);
  api.use(
    http.post(legacyApiRoute("/v1/tokens/balances"), () =>
      HttpResponse.json([
        {
          token: {
            name: "Ethereum",
            symbol: "ETH",
            decimals: 18,
            network: "ethereum",
            coinGeckoId: "ethereum",
          },
          amount: "1.5",
          availableYields: [],
        },
      ])
    )
  );
  const app = await mountWidget(
    { language },
    { wallets: mockWalletListFactory({ accounts: [accountAddress] }) }
  );
  const trigger = app.getByRole("button", { name: "0xB6…B2F7", exact: true });
  await expect.element(trigger).toBeVisible();
  return { app, trigger };
};

it("titles the account dialog and shows the account, its network and balance", async ({
  worker,
}) => {
  const { trigger } = await renderAccountDialog(worker);
  // Opened from the keyboard, where a focused control would show its ring.
  trigger.element().focus();
  await userEvent.keyboard("[Enter]");
  const dialog = page.getByRole("dialog", { name: "Account", exact: true });
  await expect.element(dialog).toBeVisible();
  await expect
    .element(dialog.getByRole("heading", { name: "Account", exact: true }))
    .toBeVisible();

  // Focus starts on the dialog, so the close button shows no focus ring.
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect.element(dialog).toHaveFocus();
  expect(getComputedStyle(close.element()).outlineStyle).toBe("none");

  await expect
    .element(dialog.getByText("0xB6…B2F7", { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByText("Mock Connector", { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByText("Connected to Ethereum", { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByText("1.5 ETH", { exact: true }))
    .toBeVisible();

  const explorer = dialog.getByRole("link", { name: /^View on explorer/ });
  await expect
    .element(explorer)
    .toHaveAttribute("href", `https://etherscan.io/address/${accountAddress}`);
  await expect.element(explorer).toHaveAttribute("target", "_blank");
});

it("lays out the explorer and disconnect actions side by side at equal width", async ({
  worker,
}) => {
  await page.viewport(480, 720);
  try {
    const { trigger } = await renderAccountDialog(worker);
    await trigger.click();
    const dialog = page.getByTestId("wallet-account-dialog");
    const explorer = dialog.getByRole("link", { name: /^View on explorer/ });
    const disconnect = dialog.getByTestId("wallet-account-disconnect");
    await expect.element(explorer).toBeVisible();
    await expect.element(disconnect).toBeVisible();

    const explorerBox = explorer.element().getBoundingClientRect();
    const disconnectBox = disconnect.element().getBoundingClientRect();
    expect(disconnectBox.top).toBe(explorerBox.top);
    expect(explorerBox.right).toBeLessThanOrEqual(disconnectBox.left);
    expect(Math.abs(explorerBox.width - disconnectBox.width)).toBeLessThan(1);
    for (const action of [explorer.element(), disconnect.element()]) {
      expect(textLineCount(action)).toBe(1);
      expect(action.scrollWidth).toBeLessThanOrEqual(action.clientWidth);
    }
  } finally {
    await restoreViewport();
  }
});

it("stacks the actions when their labels don't fit side by side", async ({
  worker,
}) => {
  await page.viewport(360, 720);
  try {
    const { trigger } = await renderAccountDialog(worker, "fr");
    await trigger.click();
    const dialog = page.getByTestId("wallet-account-dialog");
    const explorer = dialog.getByRole("link", {
      name: /^Voir dans l'explorateur/,
    });
    const disconnect = dialog.getByTestId("wallet-account-disconnect");
    await expect.element(explorer).toBeVisible();

    const explorerBox = explorer.element().getBoundingClientRect();
    const disconnectBox = disconnect.element().getBoundingClientRect();
    expect(disconnectBox.top).toBeGreaterThanOrEqual(explorerBox.bottom);
    expect(disconnectBox.width).toBe(explorerBox.width);
    for (const action of [explorer.element(), disconnect.element()]) {
      expect(textLineCount(action)).toBe(1);
      expect(action.scrollWidth).toBeLessThanOrEqual(action.clientWidth);
    }
  } finally {
    await restoreViewport();
  }
});

it("disconnects the wallet from the account dialog", async ({ worker }) => {
  const { app, trigger } = await renderAccountDialog(worker);
  await trigger.click();
  const dialog = page.getByTestId("wallet-account-dialog");
  await dialog.getByTestId("wallet-account-disconnect").click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(trigger).not.toBeInTheDocument();
  await expect
    .element(app.getByRole("button", { name: "0xB6…B2F7", exact: true }))
    .not.toBeInTheDocument();
});

/** How many lines the text inside an element runs over. */
const textLineCount = (element: Element) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const tops = new Set<number>();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (rect.width > 0) tops.add(Math.round(rect.top));
    }
  }
  return tops.size;
};

it("keeps a failed network switch on its row, retries it when chosen again and clears it when reopened", async ({
  worker,
}) => {
  setup(worker);
  const switchChain = vi.fn(async (_chainId: number) => {
    throw new Error("Wallet unavailable");
  });
  const app = await mountWidget({
    externalProviders: {
      type: "generic",
      currentAddress: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
      supportedChainIds: [mainnet.id, avalanche.id],
      provider: {
        switchChain,
        signMessage: async () =>
          ({ type: "success", signature: "signature" }) as const,
        sendTransaction: async () =>
          ({ type: "success", txHash: "hash" }) as const,
      },
    },
  });
  const open = app.getByRole("button", { name: "Ethereum", exact: true });
  await open.click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("combobox", {
    name: "Search networks",
    exact: true,
  });
  const row = dialog.getByTestId(`wallet-chain-${avalanche.id}`);
  await expect.element(search).toHaveFocus();
  const height = row.element().getBoundingClientRect().height;
  await row.click();
  // The search field's own status announces only a search with no match.
  const failed = row
    .getByRole("status")
    .filter({ hasText: "Couldn't switch. Try again" });
  await expect.element(failed).toBeVisible();
  await expect.element(row).not.toHaveAttribute("aria-busy");
  expect(row.element().getBoundingClientRect().height).toBe(height);
  await expect.element(search).toHaveFocus();

  // Choosing the row again retries the switch; the dialog stays open.
  await row.click();
  await expect.poll(() => switchChain).toHaveBeenCalledTimes(2);
  await expect.element(failed).toBeVisible();
  await expect.element(search).toHaveFocus();

  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  // The connected network's row is also named "Ethereum" until it unmounts.
  await expect.element(dialog).not.toBeInTheDocument();
  await open.click();
  await expect.element(dialog).toBeVisible();
  await expect.element(failed).not.toBeInTheDocument();
});

/** Records, every frame until stopped, whether the network picker shows `text`. */
const watchNetworkPicker = (text: string) => {
  const state = { seen: false, frame: 0 };
  const sample = () => {
    const picker = page.getByTestId("wallet-chain-dialog").query();
    if (picker?.textContent?.includes(text)) state.seen = true;
    state.frame = requestAnimationFrame(sample);
  };
  sample();
  return {
    seen: () => state.seen,
    stop: () => cancelAnimationFrame(state.frame),
  };
};

it("switches at once without asking to confirm in the wallet", async ({
  worker,
}) => {
  const { app, dialog } = await openNetworkPicker({
    api: worker,
    supportedChainIds: [mainnet.id, avalanche.id],
  });
  const prompt = watchNetworkPicker("Confirm in wallet");
  try {
    await dialog.getByTestId(`wallet-chain-${avalanche.id}`).click();
    await expect.element(dialog).not.toBeInTheDocument();
    await expect
      .element(app.getByRole("button", { name: "Avalanche", exact: true }))
      .toBeVisible();
    expect(prompt.seen()).toBe(false);
  } finally {
    prompt.stop();
  }
});

it("spins on the chosen network at once, asks to confirm in the wallet after a moment and closes once the wallet is on it", async ({
  worker,
}) => {
  setup(worker);
  // The wallet switches without its request ever answering.
  const switchChain = vi.fn((_chainId: number) => new Promise<void>(() => {}));
  const externalProviders = {
    type: "generic",
    currentAddress: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
    supportedChainIds: [mainnet.id, avalanche.id],
    provider: {
      switchChain,
      signMessage: async () =>
        ({ type: "success", signature: "signature" }) as const,
      sendTransaction: async () =>
        ({ type: "success", txHash: "hash" }) as const,
    },
  } satisfies WidgetConfig["externalProviders"];
  const app = await mountWidget({ externalProviders });
  await app.getByRole("button", { name: "Ethereum", exact: true }).click();
  const dialog = page.getByTestId("wallet-chain-dialog");
  const row = dialog.getByTestId(`wallet-chain-${avalanche.id}`);
  await expect.element(row).toBeVisible();
  const height = row.element().getBoundingClientRect().height;

  await row.click();
  await expect.element(row).toHaveAttribute("aria-busy", "true");
  await expect
    .element(row.getByRole("status"))
    .toHaveTextContent("Confirm in wallet");
  // The spinner and the prompt sit at the row's end: it keeps its height.
  expect(row.element().getBoundingClientRect().height).toBe(height);
  await expect.poll(() => switchChain).toHaveBeenCalledWith(avalanche.id);

  await app.update({
    externalProviders: { ...externalProviders, currentChain: avalanche.id },
  });
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(app.getByRole("button", { name: "Avalanche", exact: true }))
    .toBeVisible();
});

it("keeps the header wallet summary mounted while switching networks", async ({
  worker,
}) => {
  setup(worker);
  const app = await mountWidget(
    {},
    {
      wallets: mockWalletListFactory({
        accounts: ["0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7"],
      }),
    }
  );
  await app.getByRole("button", { name: "Ethereum", exact: true }).click();
  const missingSummaries = new Set<string>();
  const observer = new MutationObserver(() => {
    const header = app.hook("header");
    for (const summary of [
      "chain-modal-container",
      "account-modal-container",
    ] as const) {
      const element = app.hook(summary);
      if (!element || !header?.contains(element)) {
        missingSummaries.add(summary);
      }
    }
  });
  observer.observe(app.root, { childList: true, subtree: true });

  try {
    await page.getByTestId(`wallet-chain-${avalanche.id}`).click();
    await expect
      .element(app.getByRole("button", { name: "Avalanche", exact: true }))
      .toBeVisible();
    expect([...missingSummaries]).toEqual([]);
  } finally {
    observer.disconnect();
  }
});

it("disconnects a wallet that cannot be told, and offers to connect again", async ({
  worker,
}) => {
  setup(worker);
  const app = await mountWidget(
    {},
    {
      wallets: mockWalletListFactory({
        accounts: ["0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7"],
        connectorParams: {
          disconnect: async () => {
            throw new Error("No internet connection detected");
          },
        },
      }),
    }
  );
  await app.getByRole("button", { name: "0xB6…B2F7", exact: true }).click();
  await page.getByTestId("wallet-account-disconnect").click();

  await expect
    .element(app.getByRole("button", { name: "Connect wallet" }))
    .toBeVisible();
  await expect
    .element(app.getByRole("button", { name: "0xB6…B2F7", exact: true }))
    .not.toBeInTheDocument();
});

it("moves keyboard focus into the page a connection leaves for", async ({
  worker,
}) => {
  setup(worker);
  const app = await mountWidget(
    {},
    { wallets: mockWalletListFactory({ accounts: [accountAddress] }) }
  );
  // The mock wallet connects by itself first.
  await app.getByRole("button", { name: "0xB6…B2F7", exact: true }).click();
  await page.getByTestId("wallet-account-disconnect").click();
  const connect = app.getByRole("button", { name: "Connect wallet" });
  await expect.element(connect).toBeVisible();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

  // Dismissed, the picker returns to the button that opened it.
  connect.element().focus();
  await userEvent.keyboard("{Enter}");
  const picker = page.getByTestId("wallet-connect-dialog");
  await expect.element(picker).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(picker).not.toBeInTheDocument();
  await expect.element(connect).toHaveFocus();

  await userEvent.keyboard("{Enter}");
  const wallet = picker.getByRole("button", { name: "Mock Connector" });
  await expect.element(wallet).toBeVisible();
  wallet.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(connect).not.toBeInTheDocument();
  await expect.element(picker).not.toBeInTheDocument();
  await expect
    .poll(() =>
      focusedElement()?.contains(app.getByTestId("number-input").element())
    )
    .toBe(true);
  expect(focusedElement()?.closest(skSelector("data-sk-frame"))).not.toBeNull();
});

/** Opens the `kind` dialog, then the host disconnects and reconnects. */
const expectNoReopenAfterExternalDisconnect = async (
  kind: "account" | "chain",
  worker: typeof network
) => {
  setup(worker);
  const externalProviders = {
    type: "generic",
    currentAddress: "0x1111111111111111111111111111111111111111",
    supportedChainIds: [mainnet.id, avalanche.id],
    provider: {
      switchChain: async () => {},
      signMessage: async () =>
        ({ type: "success", signature: "signature" }) as const,
      sendTransaction: async () =>
        ({ type: "success", txHash: "hash" }) as const,
    },
  } satisfies WidgetConfig["externalProviders"];
  const app = await mountWidget({ externalProviders });
  await app
    .getByRole("button", {
      name: kind === "account" ? "0x11…1111" : "Ethereum",
      exact: true,
    })
    .click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await app.update({
    externalProviders: { ...externalProviders, currentAddress: "" },
  });
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await app.update({
    externalProviders: {
      ...externalProviders,
      currentAddress: "0x2222222222222222222222222222222222222222",
    },
  });
  await expect
    .element(app.getByRole("button", { name: "0x22…2222", exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
};

it("does not reopen the account dialog after an external disconnect", ({
  worker,
}) => expectNoReopenAfterExternalDisconnect("account", worker));

it("does not reopen the chain dialog after an external disconnect", ({
  worker,
}) => expectNoReopenAfterExternalDisconnect("chain", worker));

it.for(["account", "chain"] as const)(
  "restores keyboard focus after closing the %s dialog",
  async (kind, { worker }) => {
    setup(worker);
    const app = await mountWidget({
      externalProviders: {
        type: "generic",
        currentAddress: "0x1111111111111111111111111111111111111111",
        supportedChainIds: [mainnet.id, avalanche.id],
        provider: {
          switchChain: async () => {},
          signMessage: async () =>
            ({ type: "success", signature: "signature" }) as const,
          sendTransaction: async () =>
            ({ type: "success", txHash: "hash" }) as const,
        },
      },
    });
    const trigger = app.getByRole("button", {
      name: kind === "account" ? "0x11…1111" : "Ethereum",
      exact: true,
    });
    await trigger.click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("[Escape]");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
  }
);

it.for([
  ["Compact", "compact"],
  ["Dashboard", "dashboard"],
] as const)(
  "sizes the %s Layout's header wallet pills to their row",
  async ([, layout], { worker }) => {
    setup(worker);
    const app = await mountWidget({
      layout,
      externalProviders: {
        type: "generic",
        currentAddress: "0x1111111111111111111111111111111111111111",
        supportedChainIds: [mainnet.id, avalanche.id],
        provider: {
          switchChain: async () => {},
          signMessage: async () =>
            ({ type: "success", signature: "signature" }) as const,
          sendTransaction: async () =>
            ({ type: "success", txHash: "hash" }) as const,
        },
      },
    });
    const pills = [
      app.getByRole("button", { name: "Ethereum", exact: true }),
      app.getByRole("button", { name: "0x11…1111", exact: true }),
    ];
    for (const pill of pills) await expect.element(pill).toBeVisible();
    // Beside the Dashboard's tabs, as tall as their list; otherwise as tall
    // as a small control.
    const height =
      layout === "dashboard"
        ? app.getByRole("tablist").first().element().getBoundingClientRect()
            .height
        : 32;
    for (const pill of pills) {
      expect(pill.element().getBoundingClientRect().height).toBe(height);
    }
  }
);
