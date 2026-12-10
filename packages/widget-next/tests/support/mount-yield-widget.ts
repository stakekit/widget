import { Effect } from "effect";

/**
 * The `journeys-next` adapter of `mountWidget` (spec §9): creates
 * `<yield-widget>`, writes the Host Configuration as properties in one task,
 * fills its slots and connects it, as a host does. Its shape matches the
 * parity harness's `WidgetAdapter` (02), which wires it in; the element's own
 * tests use it directly.
 */
import { defineYieldWidget } from "../../src/app/element/define.ts";
import {
  externalNavigationTestSeam,
  walletsTestSeam,
  type YieldWidgetElement,
} from "../../src/app/element/yield-widget-element.ts";
import type { HostInput } from "../../src/services/config/host-configuration.ts";
import type {
  HostEventDetails,
  HostEventType,
} from "../../src/services/host-events/host-events.ts";
import type { WalletListFactory } from "../../src/services/wallet/wallet-connector-source.ts";

const hostEventTypes = [
  "yield-track",
  "yield-page-view",
  "yield-mount-animation-complete",
  "yield-chain-state",
  "yield-config-error",
  "yield-config-warning",
  "yield-error",
] as const satisfies ReadonlyArray<HostEventType>;

/** A dispatched host event, in dispatch order. */
export type RecordedEvent = {
  [K in HostEventType]: {
    readonly type: K;
    readonly detail: HostEventDetails[K];
  };
}[HostEventType];

type Listeners = {
  readonly [K in HostEventType]?: (
    event: CustomEvent<HostEventDetails[K]>
  ) => void;
};

export type MountYieldWidgetOptions = {
  /** Attached before the element connects, so none misses an event. */
  readonly listeners?: Listeners;
  readonly slots?: {
    readonly footer?: Node;
    readonly "chain-picker"?: Node;
  };
  /**
   * Harness only: the wallets the widget lists in place of its own (02's
   * `WalletListFactory`), set through the element's test seam.
   */
  readonly wallets?: WalletListFactory;
  /** Where the host places the widget; `document.body` by default. */
  readonly container?: HTMLElement;
  /** Runs before the element connects: attributes, early method calls. */
  readonly setup?: (element: YieldWidgetElement) => void;
  /** Runs as the element enters the page, before the first render's wait. */
  readonly onInserted?: (frame: () => HTMLElement | null) => void;
};

export type MountedYieldWidget = {
  readonly element: YieldWidgetElement;
  readonly root: ShadowRoot;
  /** The frame the host styles through `::part(frame)`. */
  readonly frame: () => HTMLElement | null;
  /** Layout elements the journeys measure; each area's issue adds its hook. */
  readonly hook: (name: string) => Element | null;
  /** Every `yield-*` event so far, in dispatch order. */
  readonly events: ReadonlyArray<RecordedEvent>;
  readonly update: (config: HostInput) => Promise<void>;
  readonly openHelp: (topic: "getInTouch" | "whatIsStakeKit") => Promise<void>;
  readonly switchChain: (chainId: number) => Promise<void>;
  /**
   * The URLs the widget sent the page to, in order (`ExternalNavigation`'s
   * `assign`), recorded through the element's test seam instead of followed.
   * New tabs still open.
   */
  readonly externalNavigations: () => ReadonlyArray<string>;
  readonly unmount: () => Promise<void>;
};

/**
 * The Layout elements the journeys measure by today's `data-rk` hooks, by
 * the `data-testid` the widget gives them; each area's issue adds its own.
 */
const hookTestIds: Readonly<Record<string, string>> = {
  "chain-modal-container": "wallet-chain-trigger",
  "account-modal-container": "wallet-account-trigger",
  header: "header",
  "tabs-section": "tabs-section",
  "borrow-steps-page": "borrow-steps",
  "borrow-steps-retry": "borrow-steps-retry",
  "borrow-complete-page": "borrow-complete",
};

const nextFrame = () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  requestAnimationFrame(() => resolve());
  return promise;
};

/** Waits for the element's flush (a microtask) and the render after it. */
export const settle = async (): Promise<void> => {
  await Promise.resolve();
  await nextFrame();
  await nextFrame();
};

export const mountYieldWidget = async (
  config: HostInput,
  options: MountYieldWidgetOptions = {}
): Promise<MountedYieldWidget> => {
  defineYieldWidget();
  const element = document.createElement("yield-widget");
  const events: Array<RecordedEvent> = [];
  for (const type of hostEventTypes) {
    element.addEventListener(type, (event) => {
      const { detail } = event as CustomEvent<HostEventDetails[typeof type]>;
      events.push({ type, detail } as RecordedEvent);
      const listener = options.listeners?.[type] as
        | ((event: Event) => void)
        | undefined;
      listener?.(event);
    });
  }
  if (options.wallets) Reflect.set(element, walletsTestSeam, options.wallets);
  const externalNavigations: Array<string> = [];
  Reflect.set(element, externalNavigationTestSeam, {
    assign: (url: string) =>
      Effect.sync(() => {
        externalNavigations.push(url);
      }),
    openTab: (url: string) =>
      Effect.sync(() => {
        window.open(url, "_blank", "noopener,noreferrer");
      }),
  });
  Object.assign(element, config);
  for (const [name, content] of Object.entries(options.slots ?? {})) {
    const slotted =
      content instanceof Element ? content : document.createElement("span");
    if (slotted !== content) slotted.append(content);
    slotted.slot = name;
    element.append(slotted);
  }
  options.setup?.(element as YieldWidgetElement);
  (options.container ?? document.body).append(element);
  options.onInserted?.(
    () =>
      element.shadowRoot?.querySelector<HTMLElement>('[part~="frame"]') ?? null
  );
  await settle();
  const root = element.shadowRoot;
  if (root === null) throw new Error("<yield-widget> has no shadow root");
  return {
    element: element as YieldWidgetElement,
    root,
    frame: () => root.querySelector<HTMLElement>('[part~="frame"]'),
    hook: (name) => {
      const testId = hookTestIds[name];
      return testId === undefined
        ? null
        : root.querySelector(`[data-testid="${testId}"]`);
    },
    events,
    update: async (update) => {
      Object.assign(element, update);
      await settle();
    },
    openHelp: async (topic) => {
      (element as YieldWidgetElement).openHelp(topic);
      await settle();
    },
    switchChain: async (chainId) => {
      (element as YieldWidgetElement).switchChain(chainId);
      await settle();
    },
    externalNavigations: () => [...externalNavigations],
    unmount: async () => {
      element.remove();
      await settle();
    },
  };
};

/**
 * The events but `yield-mount-animation-complete`, which a Widget whose mount
 * animation starts finished (test mode) sends as it mounts.
 */
export const withoutMountAnimation = (
  events: ReadonlyArray<RecordedEvent>
): ReadonlyArray<RecordedEvent> =>
  events.filter((event) => event.type !== "yield-mount-animation-complete");
