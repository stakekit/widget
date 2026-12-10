/**
 * What each `mountWidget` adapter implements: `legacy` renders the old
 * package's `SKApp` with React, `next` creates `<yield-widget>` (spec §9).
 */
import type { WalletListFactory } from "../../../src/services/wallet/wallet-connector-source.ts";
import type {
  HelpTopic,
  WidgetConfig,
  WidgetConfigChanges,
  WidgetListeners,
  WidgetSlots,
} from "./contract.ts";

/**
 * Elements the journeys measure that the public contract does not name.
 * The legacy adapter finds them by today's `data-rk` hooks; the issue that
 * ports their area gives the next adapter a way to find them.
 */
export type LayoutHook =
  | "account-modal-container"
  | "borrow-complete-page"
  | "borrow-steps-page"
  | "borrow-steps-retry"
  | "chain-modal-container"
  | "header"
  | "tabs-section";

export type MountOptions = {
  readonly listeners?: WidgetListeners;
  readonly slots?: WidgetSlots;
  /**
   * Harness only, not part of the contract: the wallets the Widget lists in
   * place of its own, such as a mock wagmi connector. Both adapters take it.
   */
  readonly wallets?: WalletListFactory;
  /** Where the host places the Widget; `document.body` by default. */
  readonly container?: HTMLElement;
  /**
   * Harness only: called as the Widget enters the page, before the adapter
   * waits for its first render, with a finder for its frame (as
   * `WidgetInstance.frame`). For a measure that must start at the first
   * painted frame, however long load makes the adapter's wait.
   */
  readonly onInserted?: (frame: () => HTMLElement | null) => void;
};

export type WidgetInstance = {
  /** The host's element: `<yield-widget>`, or the legacy React root's. */
  readonly element: HTMLElement;
  /** What the Widget renders into: the shadow root, or the legacy root. */
  readonly root: Element | ShadowRoot;
  /** The frame the host styles through `::part(frame)`. */
  readonly frame: () => HTMLElement | null;
  readonly hook: (name: LayoutHook) => Element | null;
  /** Assigns Host Configuration properties, as a host writing them does. */
  readonly update: (changes: WidgetConfigChanges) => Promise<void>;
  readonly openHelp: (topic: HelpTopic) => Promise<void>;
  readonly switchChain: (chainId: number) => Promise<void>;
  /**
   * URLs the Widget sent the page to outside itself, in order, such as Ledger
   * Live's `ledgerlive://earn`. Harness only: the legacy adapter cancels and
   * records the page's navigations; the next one reads the
   * `ExternalNavigation` fake.
   */
  readonly externalNavigations: () => ReadonlyArray<string>;
  readonly unmount: () => Promise<void>;
};

export type WidgetAdapter = {
  readonly name: "legacy" | "next";
  readonly mount: (
    config: WidgetConfig,
    options: MountOptions
  ) => Promise<WidgetInstance>;
  /**
   * Runs the Widget's animations; tests skip them by default. Resolves once
   * the page applies the switch.
   */
  readonly setAnimations: (enabled: boolean) => Promise<void>;
};
