/**
 * The `<yield-widget>` public contract the journeys are written against
 * (spec §2): Host Configuration properties, `yield-*` events, slots and
 * methods. 04 replaces these with the package's `public-api` types.
 */
import type { HostEventDetails } from "../../../src/services/host-events/host-events.ts";
import type {
  SettingsProps,
  SKHostVariant,
} from "./legacy/host-configuration.ts";

// Wallet and transaction payload types carry over unchanged (spec §2).
export type {
  SKBorrowSignatureResult,
  SKBorrowTx,
  SKBorrowTxMeta,
  SKBorrowTxResult,
  SKBorrowWallet,
  SKEip712TypedData,
} from "./legacy/host-configuration.ts";

/** Host Configuration fields the element drops (spec §2, "Removed"). */
type RemovedField =
  | "dashboardVariant"
  | "onMountAnimationComplete"
  | "portalContainer"
  | "theme"
  | "tracking";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

/** One accessor per field, named as in today's `SKAppProps`. */
export type WidgetConfig = DistributiveOmit<SettingsProps, RemovedField> & {
  readonly variant?: SKHostVariant;
};

/**
 * Properties a host writes: any of them, `undefined` unsetting one, as a
 * property assignment does.
 */
export type WidgetConfigChanges = {
  readonly [Field in keyof WidgetConfig]?: WidgetConfig[Field] | undefined;
};

/** `detail` of each event the element dispatches (04's host events). */
export type WidgetEventDetail = HostEventDetails;

export type WidgetEventName = keyof WidgetEventDetail;

/** Listeners attached before the element connects, so none misses an event. */
export type WidgetListeners = {
  readonly [Name in WidgetEventName]?: (
    event: CustomEvent<WidgetEventDetail[Name]>
  ) => void;
};

/** Host content for the element's named slots. */
export type WidgetSlots = {
  /** Below the frame; replaces `SKApp` children. */
  readonly footer?: Node;
  /** Where `chainModal` rendered; the built-in picker is its fallback. */
  readonly "chain-picker"?: Node;
};

export type HelpTopic = "getInTouch" | "whatIsStakeKit";
