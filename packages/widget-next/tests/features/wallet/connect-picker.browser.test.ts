/**
 * The wallet picker on the real wallet services, opened from Earn's Connect
 * button: its ecosystems, groups and rows, the connection attempts it starts,
 * and the injected-wallet detection behind its rows. Only the wallet
 * catalogue, extension probes and announcements, the device and the enabled
 * networks are fake (`tests/support/connect-picker.ts`). The picker stepping
 * aside for AppKit runs in the `wallet-modal-steps-aside` journey.
 */
import { avalanche } from "viem/chains";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { SubstrateChainIds } from "../../../src/domain/wallet/chain-ids.ts";
import { substrateChainsMap } from "../../../src/services/wallet/internal/adapters/substrate/chains.ts";
import { network } from "../../mocks/network.ts";
import {
  buttonNamed,
  byTestId,
  type ConnectPicker,
  cleanUpConnectPicker,
  closePicker,
  mountConnectPicker,
  type PickerWallet,
  type PickerWalletGroup,
  showPicker,
  waitForTestId,
} from "../../support/connect-picker.ts";
import type { MountedYieldWidget } from "../../support/mount-yield-widget.ts";

const substrate = {
  id: "substrate",
  chains: [substrateChainsMap.polkadot.wagmiChain],
} as const;

beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

afterEach(async () => {
  await cleanUpConnectPicker();
});

const singleGroup = (
  ...wallets: ReadonlyArray<PickerWallet>
): ReadonlyArray<PickerWalletGroup> => [{ groupName: "Wallets", wallets }];

const openPicker = async (
  options: Parameters<typeof mountConnectPicker>[0]
): Promise<ConnectPicker> => {
  const picker = await mountConnectPicker(options);
  await showPicker(picker.widget);
  return picker;
};

const dialog = (widget: MountedYieldWidget) =>
  byTestId(widget, "wallet-connect-dialog");

/** Test ids of the picker's wallet rows, in display order. */
const walletRows = (widget: MountedYieldWidget) =>
  Array.from(
    dialog(widget)?.querySelectorAll('[data-testid^="connect-wallet-"]') ?? [],
    (row) => row.getAttribute("data-testid")
  );

const walletGroups = (widget: MountedYieldWidget) =>
  Array.from(
    dialog(widget)?.querySelectorAll<HTMLElement>("ul[aria-labelledby]") ?? [],
    (group) => ({
      name: widget.root.getElementById(
        group.getAttribute("aria-labelledby") ?? ""
      )?.textContent,
      wallets: Array.from(
        group.querySelectorAll("[data-testid^='connect-wallet-']"),
        (wallet) => wallet.getAttribute("data-testid")
      ),
    })
  );

/** Waits until a wallet row is a link (install) or a button (connect). */
const waitForRow = (
  widget: MountedYieldWidget,
  testId: string,
  tagName: "A" | "BUTTON"
) =>
  expect
    .poll(() => byTestId(widget, testId)?.closest("a, button")?.tagName, {
      timeout: 5_000,
    })
    .toBe(tagName);

/** The spinner the picker shows beside its title while a wallet connects. */
const pendingSpinner = (widget: MountedYieldWidget) =>
  dialog(widget)?.querySelector("h2")?.nextElementSibling ?? null;

/** Connection requests reach the connector asynchronously after a click. */
const awaitCalls = async (picker: ConnectPicker, count: number) => {
  await expect
    .poll(() => picker.calls().length, { timeout: 5_000 })
    .toBeGreaterThanOrEqual(count);
  return picker.calls();
};

const press = (widget: MountedYieldWidget, testId: string) =>
  byTestId(widget, testId)?.click();

describe("wallet connection picker", () => {
  it("opens onto every ecosystem's wallets, with chips that narrow the list to one", async () => {
    const { widget } = await openPicker({
      extensions: ["extension"],
      groups: singleGroup(
        { id: "metamask" },
        { id: "extension", injected: {} },
        { id: "talisman", family: substrate }
      ),
    });
    await waitForTestId(widget, "connect-wallet-evm-extension");

    // No ecosystem to choose first: what the user has leads, named by its
    // ecosystem, then each ecosystem's other wallets.
    await expect
      .poll(() => walletGroups(widget))
      .toEqual([
        { name: "Installed", wallets: ["connect-wallet-evm-extension"] },
        { name: "EVM", wallets: ["connect-wallet-evm-metamask"] },
        { name: "substrate", wallets: ["connect-wallet-substrate-talisman"] },
      ]);
    expect(
      byTestId(widget, "connect-wallet-evm-extension")?.textContent
    ).toContain("EVM");
    expect(buttonNamed(widget, "All")?.getAttribute("aria-pressed")).toBe(
      "true"
    );

    buttonNamed(widget, "substrate")?.click();
    await expect
      .poll(() => walletRows(widget))
      .toEqual(["connect-wallet-substrate-talisman"]);
    expect(buttonNamed(widget, "substrate")?.getAttribute("aria-pressed")).toBe(
      "true"
    );

    buttonNamed(widget, "All")?.click();
    await expect.poll(() => walletRows(widget)).toHaveLength(3);
  });

  it.each([
    {
      name: "an EVM wallet on an enabled EVM chain",
      initialChain: avalanche.id,
      wallet: { id: "metamask" },
      testId: "connect-wallet-evm-metamask",
      chainId: avalanche.id,
    },
    {
      name: "a Substrate wallet on one of its chains",
      initialChain: SubstrateChainIds.Polkadot,
      wallet: { id: "talisman", family: substrate },
      testId: "connect-wallet-substrate-talisman",
      chainId: SubstrateChainIds.Polkadot,
    },
    {
      name: "an EVM wallet when the initial chain belongs to another family",
      initialChain: SubstrateChainIds.Polkadot,
      wallet: { id: "metamask" },
      testId: "connect-wallet-evm-metamask",
      chainId: undefined,
    },
    {
      name: "a Substrate wallet when the initial chain is an EVM chain",
      initialChain: avalanche.id,
      wallet: { id: "talisman", family: substrate },
      testId: "connect-wallet-substrate-talisman",
      chainId: undefined,
    },
  ] satisfies ReadonlyArray<{
    name: string;
    initialChain: number;
    wallet: PickerWallet;
    testId: string;
    chainId: number | undefined;
  }>)(
    "requests the host's initial chain only when supported: $name",
    async ({ initialChain, wallet, testId, chainId }) => {
      const picker = await openPicker({
        groups: singleGroup(wallet),
        initialChain,
        networks: ["ethereum", "avalanche-c"],
      });
      await waitForTestId(picker.widget, testId);
      press(picker.widget, testId);

      expect(await awaitCalls(picker, 1)).toEqual([
        { walletId: wallet.id, chainId },
      ]);
    }
  );

  it("ignores an initial chain that the project has not enabled", async () => {
    const picker = await openPicker({
      groups: singleGroup({ id: "metamask" }),
      initialChain: avalanche.id,
      networks: ["ethereum"],
    });
    await waitForTestId(picker.widget, "connect-wallet-evm-metamask");
    press(picker.widget, "connect-wallet-evm-metamask");

    expect(await awaitCalls(picker, 1)).toEqual([
      { walletId: "metamask", chainId: undefined },
    ]);
  });

  it("keeps the first connection pending when its wallet row is clicked again", async () => {
    const picker = await openPicker({
      groups: singleGroup({ id: "metamask" }),
    });
    const { widget } = picker;
    await waitForTestId(widget, "connect-wallet-evm-metamask");
    press(widget, "connect-wallet-evm-metamask");
    await expect.poll(() => pendingSpinner(widget)).not.toBeNull();
    await awaitCalls(picker, 1);

    press(widget, "connect-wallet-evm-metamask");
    // Lets an interrupted first attempt reach the wallet again, if it would.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(picker.calls()).toEqual([
      { walletId: "metamask", chainId: undefined },
    ]);
    expect(pendingSpinner(widget)).not.toBeNull();
  });

  it("abandons a pending connection when the picker closes so the reopened picker connects again", async () => {
    const picker = await openPicker({
      groups: singleGroup({ id: "metamask" }),
    });
    const { widget } = picker;
    await waitForTestId(widget, "connect-wallet-evm-metamask");
    press(widget, "connect-wallet-evm-metamask");
    await expect.poll(() => pendingSpinner(widget)).not.toBeNull();

    await closePicker(widget);
    await showPicker(widget);
    await waitForTestId(widget, "connect-wallet-evm-metamask");
    expect(pendingSpinner(widget)).toBeNull();

    press(widget, "connect-wallet-evm-metamask");
    await expect.poll(() => pendingSpinner(widget)).not.toBeNull();
    expect(await awaitCalls(picker, 2)).toHaveLength(2);
  });

  it.each(["desktop", "mobile"] as const)(
    "offers remote wallets for connection on %s",
    async (device) => {
      const picker = await openPicker({
        device,
        groups: singleGroup({ id: "walletconnect" }),
      });
      await waitForTestId(picker.widget, "connect-wallet-evm-walletconnect");
      press(picker.widget, "connect-wallet-evm-walletconnect");

      expect(await awaitCalls(picker, 1)).toEqual([
        { walletId: "walletconnect", chainId: undefined },
      ]);
    }
  );

  it("lists detected extensions first under Installed, then catalogue groups in order", async () => {
    const { widget } = await openPicker({
      announcedWallets: ["discovered"],
      extensions: ["keplr-like"],
      groups: [
        { groupName: "Primary", wallets: [{ id: "primary-wallet" }] },
        {
          groupName: "Other",
          wallets: [{ id: "other-wallet" }, { id: "keplr-like", injected: {} }],
        },
      ],
    });
    await waitForTestId(widget, "connect-wallet-evm-test.discovered");

    // Discovery announces asynchronously; wait for the settled grouping.
    await expect
      .poll(() => walletGroups(widget))
      .toEqual([
        {
          name: "Installed",
          wallets: [
            "connect-wallet-evm-keplr-like",
            "connect-wallet-evm-test.discovered",
          ],
        },
        { name: "Primary", wallets: ["connect-wallet-evm-primary-wallet"] },
        { name: "Other", wallets: ["connect-wallet-evm-other-wallet"] },
      ]);
  });

  it("shows remote wallets while an extension probe is still pending", async () => {
    const { widget } = await openPicker({
      groups: singleGroup(
        { id: "slow-extension", injected: { unsettled: true } },
        { id: "metamask" },
        { id: "talisman", family: substrate }
      ),
    });
    // Every ecosystem's remote wallets list at once, no ecosystem chosen.
    await waitForTestId(widget, "connect-wallet-evm-metamask");
    expect(
      byTestId(widget, "connect-wallet-substrate-talisman")
    ).not.toBeNull();
    expect(byTestId(widget, "connect-wallet-evm-slow-extension")).toBeNull();
  });

  it("keeps a host group named Installed apart from detected extensions", async () => {
    const { widget } = await openPicker({
      extensions: ["extension"],
      groups: [
        { groupName: "Installed", wallets: [{ id: "host-remote" }] },
        { groupName: "Wallets", wallets: [{ id: "extension", injected: {} }] },
      ],
    });
    await waitForTestId(widget, "connect-wallet-evm-extension");

    await expect
      .poll(() => walletGroups(widget))
      .toEqual([
        { name: "Installed", wallets: ["connect-wallet-evm-extension"] },
        { name: "Installed", wallets: ["connect-wallet-evm-host-remote"] },
      ]);
  });

  it("offers to install a missing extension on desktop instead of connecting", async () => {
    const picker = await openPicker({
      groups: singleGroup(
        {
          id: "fireblocks",
          injected: { installUrl: "https://example.com/fireblocks" },
        },
        { id: "metamask" }
      ),
    });
    const { widget } = picker;
    await waitForRow(widget, "connect-wallet-evm-fireblocks", "A");

    const install = byTestId(widget, "connect-wallet-evm-fireblocks")?.closest(
      "a"
    );
    expect(install?.textContent).toContain("Install");
    expect(install?.getAttribute("href")).toBe(
      "https://example.com/fireblocks"
    );
    expect(install?.getAttribute("target")).toBe("_blank");

    // Not followed: the link would leave the test page.
    install?.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
    install?.click();
    expect(picker.calls()).toEqual([]);
  });

  it.each([
    {
      name: "on mobile",
      device: "mobile",
      injected: { installUrl: "https://example.com/extension" },
    },
    { name: "without a store page", device: "desktop", injected: {} },
  ] as const)(
    "hides a missing extension $name",
    async ({ device, injected }) => {
      const { widget } = await openPicker({
        device,
        groups: singleGroup({ id: "extension", injected }, { id: "remote" }),
      });
      await waitForTestId(widget, "connect-wallet-evm-remote");

      expect(byTestId(widget, "connect-wallet-evm-extension")).toBeNull();
    }
  );

  it("hides ecosystems without available wallets", async () => {
    const { widget } = await openPicker({
      groups: singleGroup(
        { id: "metamask" },
        { id: "talisman", family: substrate, injected: {} }
      ),
    });

    // A single remaining ecosystem lists its wallets with no filter.
    await waitForTestId(widget, "connect-wallet-evm-metamask");
    expect(buttonNamed(widget, "substrate")).toBeUndefined();
    expect(buttonNamed(widget, "All")).toBeUndefined();
  });

  it("tells the user an extension removed after opening is not available", async () => {
    const picker = await openPicker({
      extensions: ["extension"],
      groups: singleGroup({ id: "extension", injected: {} }),
    });
    const { widget } = picker;
    await waitForTestId(widget, "connect-wallet-evm-extension");

    picker.uninstall("extension");
    press(widget, "connect-wallet-evm-extension");

    await expect
      .poll(() => dialog(widget)?.querySelector('[role="alert"]')?.textContent)
      .toBe(
        "This wallet is no longer available. Enable or install its extension and try again."
      );
    expect(picker.calls()).toEqual([]);
  });

  it.each([
    { outcome: "connect", extensions: ["extension"], tagName: "BUTTON" },
    { outcome: "install", extensions: [], tagName: "A" },
  ] as const)(
    "shows an extension still being checked in place until it offers to $outcome",
    async ({ extensions, tagName }) => {
      const picker = await openPicker({
        extensions,
        groups: singleGroup(
          { id: "first" },
          {
            id: "extension",
            injected: {
              installUrl: "https://example.com/extension",
              unsettled: true,
            },
          },
          { id: "last" }
        ),
      });
      const { widget } = picker;
      await waitForTestId(widget, "connect-wallet-evm-extension");
      const rows = [
        "connect-wallet-evm-first",
        "connect-wallet-evm-extension",
        "connect-wallet-evm-last",
      ];
      expect(walletRows(widget)).toEqual(rows);
      const checking = byTestId(widget, "connect-wallet-evm-extension");
      expect(checking?.closest("[aria-busy]")?.getAttribute("aria-busy")).toBe(
        "true"
      );
      expect(checking?.textContent).toContain("Checking");

      picker.settle("extension");
      await waitForRow(widget, "connect-wallet-evm-extension", tagName);

      expect(walletRows(widget)).toEqual(rows);
      expect(
        byTestId(widget, "connect-wallet-evm-extension")?.closest("[aria-busy]")
      ).toBeNull();
    }
  );

  it("keeps an extension detected after opening in its group until the next open", async () => {
    const picker = await openPicker({
      extensions: ["extension"],
      groups: [
        { groupName: "Primary", wallets: [{ id: "remote" }] },
        {
          groupName: "Other",
          wallets: [
            {
              id: "extension",
              injected: {
                installUrl: "https://example.com/extension",
                unsettled: true,
              },
            },
          ],
        },
      ],
    });
    const { widget } = picker;
    await waitForTestId(widget, "connect-wallet-evm-extension");

    picker.settle("extension");
    await waitForRow(widget, "connect-wallet-evm-extension", "BUTTON");
    await expect
      .poll(() => walletGroups(widget))
      .toEqual([
        { name: "Primary", wallets: ["connect-wallet-evm-remote"] },
        { name: "Other", wallets: ["connect-wallet-evm-extension"] },
      ]);

    await closePicker(widget);
    await showPicker(widget);
    await waitForTestId(widget, "connect-wallet-evm-extension");
    // The reopened session groups by the detection results it starts with.
    await expect
      .poll(() => walletGroups(widget))
      .toEqual([
        { name: "Installed", wallets: ["connect-wallet-evm-extension"] },
        { name: "Primary", wallets: ["connect-wallet-evm-remote"] },
      ]);
  });

  it("detects extensions again on reopen, updating the last detection in place", async () => {
    const picker = await openPicker({
      groups: singleGroup(
        { id: "remote" },
        {
          id: "extension",
          injected: { installUrl: "https://example.com/extension" },
        }
      ),
    });
    const { widget } = picker;
    await waitForRow(widget, "connect-wallet-evm-extension", "A");
    await closePicker(widget);

    picker.hold("extension");
    await showPicker(widget);
    await waitForTestId(widget, "connect-wallet-evm-extension");
    expect(
      byTestId(widget, "connect-wallet-evm-extension")?.closest("a, button")
        ?.tagName
    ).toBe("A");
    const rows = walletRows(widget);

    picker.install("extension");
    picker.settle("extension");
    await waitForRow(widget, "connect-wallet-evm-extension", "BUTTON");
    expect(walletRows(widget)).toEqual(rows);

    // The extension detected on reopen connects.
    press(widget, "connect-wallet-evm-extension");
    expect(await awaitCalls(picker, 1)).toEqual([
      { walletId: "extension", chainId: undefined },
    ]);
  });

  it("detects extensions before the picker first opens", async () => {
    const picker = await mountConnectPicker({
      groups: singleGroup(
        { id: "remote" },
        {
          id: "extension",
          injected: { installUrl: "https://example.com/extension" },
        }
      ),
    });
    const { widget } = picker;
    await expect
      .poll(() => picker.settledProbes("extension"), { timeout: 10_000 })
      .toBeGreaterThan(0);

    picker.hold("extension");
    await showPicker(widget);
    await waitForTestId(widget, "connect-wallet-evm-extension");
    expect(
      byTestId(widget, "connect-wallet-evm-extension")?.closest("a, button")
        ?.tagName
    ).toBe("A");
  });
});
