import { mock } from "@wagmi/connectors";
import type { CreateConnectorFn } from "@wagmi/core";
import { Effect, Latch, Stream } from "effect";
import { HttpResponse, http } from "msw";
import { type Address, type Chain, UserRejectedRequestError } from "viem";
import { expect, vi } from "vitest";

import type { HostInput } from "../../src/services/config/host-configuration.ts";
import { evmChainGroup } from "../../src/services/wallet/evm-chain-group.ts";
import type { WalletListFactory } from "../../src/services/wallet/wallet-connector-source.ts";
import type { WalletList } from "../../src/services/wallet/wallet-descriptors.ts";
import { WalletNotAvailableError } from "../../src/services/wallet/wallet-errors.ts";
import { yieldApiRoute } from "../mocks/api-routes.ts";
import { network } from "../mocks/network.ts";
import {
  type MountedYieldWidget,
  mountYieldWidget,
} from "./mount-yield-widget.ts";

export type PickerWallet = Readonly<{
  id: string;
  /** Wallet family publishing its own chains; omitted for wagmi EVM wallets. */
  family?: Readonly<{ id: string; chains: ReadonlyArray<Chain> }>;
  /** Needs an injected provider (browser extension); omitted for remote wallets. */
  injected?: Readonly<{
    installUrl?: string;
    /** The provider probe waits until the test settles it, as a slow SDK check does. */
    unsettled?: true;
  }>;
}>;

export type PickerWalletGroup = Readonly<{
  groupName: string;
  wallets: ReadonlyArray<PickerWallet>;
}>;

type ConnectorCall = Readonly<{
  walletId: string;
  chainId: number | undefined;
}>;

/** An injected wallet's provider probe: held while its gate is closed. */
type Probe = { readonly gate: Latch.Latch; settled: number };

const account: Address = "0x0000000000000000000000000000000000000001";

/**
 * A fake wallet connector. Connection requests are recorded and held open, as
 * a wallet awaiting approval would, until the test declines them. An injected
 * wallet is present while its id is in `extensions`, as its probe reports once
 * let through; connecting without it fails as a family connector does.
 */
const fakeWallet =
  (
    wallet: PickerWallet,
    calls: Array<ConnectorCall>,
    pending: Array<() => void>,
    extensions: Set<string>,
    probe: Probe
  ): WalletList[number]["wallets"][number] =>
  () => ({
    availability: wallet.injected
      ? {
          _tag: "Injected",
          detect: probe.gate.await.pipe(
            Effect.andThen(
              Effect.sync(() => {
                probe.settled += 1;
                return extensions.has(wallet.id);
              })
            )
          ),
          ...(wallet.injected.installUrl === undefined
            ? {}
            : { installUrl: wallet.injected.installUrl }),
        }
      : { _tag: "Remote" },
    chainGroup: wallet.family
      ? { id: wallet.family.id, title: wallet.family.id, iconUrl: "" }
      : evmChainGroup,
    iconBackground: "#fff",
    iconUrl: "",
    id: wallet.id,
    name: wallet.id,
    createConnector:
      ({ walletDetails }): CreateConnectorFn =>
      (config) => ({
        ...mock({ accounts: [account] })(config),
        id: wallet.id,
        name: wallet.id,
        walletDetails,
        ...(wallet.family && {
          $filteredChains: Stream.succeed([...wallet.family.chains]),
        }),
        connect: (parameters) => {
          if (wallet.injected && !extensions.has(wallet.id)) {
            return Promise.reject(
              new WalletNotAvailableError({ walletId: wallet.id })
            );
          }
          calls.push({ walletId: wallet.id, chainId: parameters?.chainId });
          const { promise, reject } = Promise.withResolvers<never>();
          pending.push(() =>
            reject(new UserRejectedRequestError(new Error("declined")))
          );
          return promise;
        },
      }),
  });

/** Makes the browser look like a phone: mobile user agent. */
const emulateMobileDevice = () =>
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");

/** Makes the browser look like a desktop: no touch events. */
const emulateDesktopDevice = () => {
  const createEvent = document.createEvent.bind(document);
  vi.spyOn(document, "createEvent").mockImplementation(
    (eventInterface: string) => {
      if (eventInterface === "TouchEvent") {
        throw new DOMException("Not supported", "NotSupportedError");
      }
      return createEvent(eventInterface);
    }
  );
};

export type ConnectPicker = Readonly<{
  widget: MountedYieldWidget;
  /** Connection requests that reached the wallet connectors. */
  calls: () => ReadonlyArray<ConnectorCall>;
  /** Injects the wallet's provider, as installing its extension does. */
  install: (walletId: string) => void;
  /** Removes the wallet's provider, as disabling its extension does. */
  uninstall: (walletId: string) => void;
  /** Lets the wallet's waiting and later probes report. */
  settle: (walletId: string) => void;
  /** Makes the wallet's later probes wait until settled, as a slow SDK check does. */
  hold: (walletId: string) => void;
  /** How many of the wallet's provider probes have reported. */
  settledProbes: (walletId: string) => number;
  /** Declines every connection request still awaiting approval. */
  declinePending: () => void;
}>;

/** What the test mounted, so `cleanUpConnectPicker` can let it go. */
let mounted: ConnectPicker | undefined;
let announcer: (() => void) | undefined;

/**
 * Mounts `<yield-widget>` with a fake wallet catalogue on the real wallet
 * services. Only the wallet connectors, the injected providers they detect,
 * browser-extension announcements (EIP-6963), the device and the
 * enabled-networks API response are fake.
 */
export const mountConnectPicker = async (options: {
  readonly groups: ReadonlyArray<PickerWalletGroup>;
  readonly announcedWallets?: ReadonlyArray<string>;
  readonly networks?: ReadonlyArray<string>;
  readonly initialChain?: HostInput["initialChain"];
  /** Ids of injected wallets whose provider is present; defaults to none. */
  readonly extensions?: ReadonlyArray<string>;
  readonly device?: "desktop" | "mobile";
}): Promise<ConnectPicker> => {
  if (options.device === "mobile") emulateMobileDevice();
  else emulateDesktopDevice();
  const extensions = new Set(options.extensions);
  const probes = new Map(
    options.groups.flatMap(({ wallets }) =>
      wallets.map(
        (wallet) =>
          [
            wallet.id,
            {
              gate: Latch.makeUnsafe(!wallet.injected?.unsettled),
              settled: 0,
            },
          ] as const
      )
    )
  );
  const probe = (walletId: string) => {
    const found = probes.get(walletId);
    if (!found) throw new Error(`No wallet ${walletId} in the picker`);
    return found;
  };
  const calls: Array<ConnectorCall> = [];
  const pending: Array<() => void> = [];
  const announcedWallets = options.announcedWallets ?? [];
  announcer = () => {
    for (const name of announcedWallets) {
      window.dispatchEvent(
        new CustomEvent("eip6963:announceProvider", {
          detail: Object.freeze({
            info: {
              icon: "data:image/svg+xml,<svg/>",
              name,
              rdns: `test.${name}`,
              uuid: crypto.randomUUID(),
            },
            provider: {
              request: async () => [],
              on: () => {},
              removeListener: () => {},
            },
          }),
        })
      );
    }
  };
  window.addEventListener("eip6963:requestProvider", announcer);
  network.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json(
        (options.networks ?? ["ethereum"]).map((id) => ({ id }))
      )
    )
  );
  const wallets: WalletListFactory = () =>
    options.groups.map((group) => ({
      groupName: group.groupName,
      wallets: group.wallets.map((wallet) =>
        fakeWallet(wallet, calls, pending, extensions, probe(wallet.id))
      ),
    }));
  const widget = await mountYieldWidget(
    {
      apiKey: "key",
      disableInjectedProviderDiscovery: announcedWallets.length === 0,
      ...(options.initialChain === undefined
        ? {}
        : { initialChain: options.initialChain }),
      variant: "default",
    },
    { wallets }
  );
  mounted = {
    widget,
    calls: () => [...calls],
    install: (walletId) => {
      extensions.add(walletId);
    },
    uninstall: (walletId) => {
      extensions.delete(walletId);
    },
    settle: (walletId) => {
      probe(walletId).gate.openUnsafe();
    },
    hold: (walletId) => {
      probe(walletId).gate.closeUnsafe();
    },
    settledProbes: (walletId) => probe(walletId).settled,
    declinePending: () => {
      for (const decline of pending.splice(0)) decline();
    },
  };
  return mounted;
};

/** Declines what is pending, unmounts the widget and restores the device. */
export const cleanUpConnectPicker = async () => {
  mounted?.declinePending();
  await mounted?.widget.unmount();
  mounted = undefined;
  if (announcer)
    window.removeEventListener("eip6963:requestProvider", announcer);
  announcer = undefined;
  network.resetHandlers();
  vi.restoreAllMocks();
  localStorage.clear();
};

/** The element in the widget with `testId`. */
export const byTestId = (widget: MountedYieldWidget, testId: string) =>
  widget.root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

/** The widget's button whose text is `name`. */
export const buttonNamed = (widget: MountedYieldWidget, name: string) =>
  Array.from(widget.root.querySelectorAll("button")).find(
    (candidate) => candidate.textContent?.trim() === name
  );

/** Waits until the widget shows `testId`. */
export const waitForTestId = (widget: MountedYieldWidget, testId: string) =>
  expect
    .poll(() => byTestId(widget, testId), { timeout: 5_000 })
    .not.toBeNull();

/** Opens the picker from the Earn page's Connect button. */
export const showPicker = async (widget: MountedYieldWidget) => {
  await expect
    .poll(() => buttonNamed(widget, "Connect wallet"), { timeout: 10_000 })
    .toBeDefined();
  buttonNamed(widget, "Connect wallet")?.click();
  await waitForTestId(widget, "wallet-connect-dialog");
};

/** Closes the picker from its Close button. */
export const closePicker = async (widget: MountedYieldWidget) => {
  byTestId(widget, "wallet-connect-dialog")
    ?.querySelector<HTMLButtonElement>('button[aria-label="Close"]')
    ?.click();
  await expect.poll(() => byTestId(widget, "wallet-connect-dialog")).toBeNull();
};
