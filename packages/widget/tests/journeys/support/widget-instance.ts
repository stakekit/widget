/**
 * What `mountWidget` takes and returns: the mounted `<yield-widget>` as the
 * journeys see it (spec §9).
 */
import type { WalletListFactory } from "../../../src/services/wallet/wallet-connector-source.ts";
import type {
  HelpTopic,
  WidgetConfigChanges,
  WidgetListeners,
  WidgetSlots,
} from "./contract.ts";

/**
 * Elements the journeys measure that the public contract does not name,
 * found by the `data-testid` the widget gives them.
 */
type LayoutHook =
  | "account-modal-container"
  | "borrow-complete-page"
  | "borrow-steps-page"
  | "borrow-steps-retry"
  | "chain-modal-container"
  | "header"
  | "header-loading"
  | "tabs-section";

export type MountOptions = {
  readonly listeners?: WidgetListeners;
  readonly slots?: WidgetSlots;
  /**
   * Harness only, not part of the contract: the wallets the Widget lists in
   * place of its own, such as a mock wagmi connector.
   */
  readonly wallets?: WalletListFactory;
  /** Where the host places the Widget; `document.body` by default. */
  readonly container?: HTMLElement;
  /**
   * Harness only: called as the Widget enters the page, before `mountWidget`
   * waits for its first render, with a finder for its frame (as
   * `WidgetInstance.frame`). For a measure that must start at the first
   * painted frame, however long load makes that wait.
   */
  readonly onInserted?: (frame: () => HTMLElement | null) => void;
};

export type WidgetInstance = {
  /** The host's element: `<yield-widget>`. */
  readonly element: HTMLElement;
  /** What the Widget renders into: its shadow root. */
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
   * Live's `ledgerlive://earn`. Harness only: read from the element's
   * `ExternalNavigation` fake.
   */
  readonly externalNavigations: () => ReadonlyArray<string>;
  readonly unmount: () => Promise<void>;
};
