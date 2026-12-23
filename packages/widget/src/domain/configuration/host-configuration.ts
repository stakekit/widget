import type { YieldCategory, YieldProviderId } from "../earn/contract.js";
import type {
  SupportedSKChainIds,
  WalletPolicy as SKWalletPolicy,
} from "../wallet/contract.js";
import type {
  SKBorrowExternalProviders,
  SKExternalProviders,
  SKNetwork,
  SKRawExternalProviders,
  SKToken,
} from "../wallet/contract.js";
import type { SKAppearance } from "./appearance.js";

/** Host integration preset: presentation, theme, wallet catalogue and tracking. */
export type SKHostVariant = "zerion" | "utila" | "default" | "finery" | "porto";

/** The page arrangement the Widget presents. */
export type SKLayout = "compact" | "dashboard";

export type SKTranslationTree = Readonly<{
  [key: string]: string | SKTranslationTree;
}>;

export type SKLanguage = "en" | "fr";

/**
 * Which Borrow markets the widget lists: `"enabled"` lists only markets
 * enabled for the API key's project; `"all"` lists every supported market.
 */
export type SKBorrowMarketsScope = "all" | "enabled";

/** Per-language translation overrides, deep-merged over the widget's own strings. */
export type SKCustomTranslations = Partial<
  Record<SKLanguage, { translation: SKTranslationTree }>
>;

/**
 * Preferred yield per token, keyed by network and then by
 * `${network}-${address}` (`${network}-` for a native token; case-insensitive).
 * The value is a yield ID, or `"*"` for the widget's default choice.
 */
export type SKPreferredTokenYieldsPerNetwork = Readonly<
  Partial<Record<SKNetwork, Readonly<Record<`${string}-${string}`, string>>>>
>;

/**
 * Yield provider IDs to list first in each dashboard category tab, in rank
 * order. Matches a yield's provider, not the validators it stakes with.
 * Known IDs are in `YieldProviderId`; other strings are accepted so newer
 * providers work before the widget lists them.
 */
export type SKYieldProviderOrder = Partial<
  Record<YieldCategory, Array<YieldProviderId | (string & {})>>
>;

/**
 * The Host Configuration: one `<yield-widget>` property per field (spec §2).
 * Each top-level string, boolean or enum also has a kebab-case attribute
 * (`apiKey` is `api-key`). Synchronous writes are checked together in a microtask.
 */
type ConfigurationFields = {
  /** StakeKit API key. Read at mount; replace the element to change it. */
  apiKey: string;
  /** StakeKit API base URL. Read at mount; replace the element to change it. */
  baseUrl?: string;
  /** Borrow API URL. Read at mount; replace the element to change it. */
  borrowApiUrl?: string;
  /** Borrow market catalog listed for new borrows. Defaults to `"all"`. */
  borrowMarketsScope?: SKBorrowMarketsScope;
  /** Yields API URL. Read at mount; replace the element to change it. */
  yieldsApiUrl?: string;
  /** Colors, color scheme, radius, control heights and fonts. Changes apply live. */
  appearance?: SKAppearance;
  /** Hides the network badge on token icons. */
  hideNetworkLogo?: boolean;
  /** Hides the estimated gas fee on the review screen. Commission and protocol fees stay visible. */
  hideGasFee?: boolean;
  /** Skips the initial layout and reveal animation. */
  disableInitLayoutAnimation?: boolean;
  /** Keeps the amount input font size fixed instead of shrinking it for long values. */
  disableResizingInputFontSize?: boolean;
  /** Stops the widget scrolling the window to the top on navigation. */
  disableAutoScrollToTop?: boolean;
  /** UI language. Defaults to the browser language, falling back to English. */
  language?: SKLanguage;
  /** Runs inside a Safe app and connects through the Safe wallet. Read at mount. */
  isSafe?: boolean;
  /** Ignores injected EVM wallets announced through EIP-6963. Read at mount. */
  disableInjectedProviderDiscovery?: boolean;
  /** Changes how a wallet is shown in the wallet list. Read at mount. */
  mapWalletFn?: (props: {
    /** Wallet ID, as used by `walletPolicy`. */
    id: string;
    iconUrl: string | (() => Promise<string>);
    name: string;
    iconBackground: string;
  }) => {
    iconUrl: string | (() => Promise<string>);
    name: string;
    iconBackground: string;
  };
  /** Filters, orders and groups the wallet list by wallet ID. Read at mount. */
  walletPolicy?: SKWalletPolicy;
  /**
   * Translation overrides per language. Keys formerly under `dashboard.*`
   * are in their Feature's namespace (such as `borrow.*`, `portfolio.*`,
   * `positions.*` and `tabs.*`).
   */
  customTranslations?: SKCustomTranslations;
  /** Validator rules per network ID, or `"*"` for every network without its own entry. */
  validatorsConfig?: Partial<
    Record<
      SKNetwork | "*",
      {
        /** Shows only these validator addresses. */
        allowed?: string[];
        /** Hides these validator addresses, even when allowed. */
        blocked?: string[];
        /**
         * Marks these validator addresses as preferred. With `preferredOrder:
         * "listed"`, their order ranks them.
         */
        preferred?: string[];
        /**
         * How preferred validators are ordered. `"rewardRate"` (the default)
         * keeps the widget's own order: by reward rate where the layout ranks
         * validators by it, as the API lists them otherwise. `"listed"` shows
         * the `preferred` addresses first, in the order given, and Earn starts
         * on the first eligible one unless a link requests another validator.
         */
        preferredOrder?: "rewardRate" | "listed";
        /** Also keeps the API's preferred validators. Defaults to `true`. */
        mergePreferredWithDefault?: boolean;
        /** Shows only preferred validators. Defaults to `false`. */
        preferredOnly?: boolean;
      }
    >
  >;
  /** Token icon URLs by token symbol, or a function returning the URL for a token. */
  tokenIconMapping?: Record<string, string> | ((token: SKToken) => string);
  /** Network icon URLs by network ID (for example `"ethereum"`), or a function returning one. */
  chainIconMapping?:
    | Partial<Record<SKNetwork, string>>
    | ((network: SKNetwork) => string);
  /**
   * The Layout: `"compact"` shows one page at a time; `"dashboard"` enables
   * the dashboard route tree and category yield grouping by default.
   * Defaults to `"compact"`.
   */
  layout?: SKLayout;
  /**
   * Order of yield categories; the first is selected by default. Omitted
   * categories follow in the default order: DeFi, Stake, RWA.
   */
  yieldCategoryOrder?: YieldCategory[];
  /**
   * Lists these yield providers first within each category tab, and selects
   * the first one by default. Applies only with category yield grouping.
   */
  yieldProviderOrder?: SKYieldProviderOrder;
  /** Lists yields flat or grouped by category. Defaults to `"category"` in the dashboard Layout, else `"flat"`. */
  yieldGrouping?: "flat" | "category";
  /**
   * Offers institutional wallets instead of the regular wallet list. Read at
   * mount. The Finery variant forces it; either rejects `externalProviders`.
   */
  institutionalWallets?: boolean;
  /** Hides the chain selector in the header. */
  hideChainSelector?: boolean;
  /** Hides the account and chain selector in the dashboard header. */
  hideAccountAndChainSelector?: boolean;
  /** Yield to preselect for a token. */
  preferredTokenYieldsPerNetwork?: SKPreferredTokenYieldsPerNetwork;
  /** TON Connect manifest URL. Defaults to StakeKit's manifest. Read at mount. */
  tonConnectManifestUrl?: string;
  /** Chain to request when the user connects a wallet. */
  initialChain?: SupportedSKChainIds;
  /** Enables Borrow. Read at mount; replace the element to change it. Needs `layout: "dashboard"`. */
  borrowEnabled?: boolean;
  /**
   * Connects the widget to a host-owned wallet. Adding or removing it after
   * mount is a `yield-config-error`; with `borrowEnabled`, the wallet must
   * support Borrow, which a `raw` one never does.
   */
  externalProviders?:
    | SKExternalProviders
    | SKBorrowExternalProviders
    | SKRawExternalProviders;
  /** Host integration preset. Defaults to `"default"`. */
  variant?: SKHostVariant;
};

type BorrowMode =
  | { borrowEnabled?: false }
  | {
      borrowEnabled: true;
      layout: "dashboard";
      yieldGrouping?: "category";
      externalProviders?: SKBorrowExternalProviders;
    };

type WalletMode =
  | { externalProviders?: never }
  | {
      variant?: Exclude<SKHostVariant, "finery">;
      institutionalWallets?: false;
    };

/** Complete Host Configuration. Borrow and wallet choices are checked together. */
export type YieldWidgetConfiguration = ConfigurationFields &
  BorrowMode &
  WalletMode;

/** These fields are captured once per Widget Instance (ADR 0004). */
export const mountFixedFields = [
  "apiKey",
  "baseUrl",
  "borrowApiUrl",
  "borrowEnabled",
  "yieldsApiUrl",
] as const satisfies ReadonlyArray<keyof ConfigurationFields>;

export const walletTopologyFields = [
  "chainIconMapping",
  "disableInjectedProviderDiscovery",
  "institutionalWallets",
  "isSafe",
  "mapWalletFn",
  "tonConnectManifestUrl",
  "walletPolicy",
] as const satisfies ReadonlyArray<keyof ConfigurationFields>;

type FixedField =
  | (typeof mountFixedFields)[number]
  | (typeof walletTopologyFields)[number];

/**
 * A patch of live fields. Explicit `undefined` unsets an option. An existing
 * host wallet can be replaced, not added or removed.
 */
export type YieldWidgetUpdate = {
  [
    Key in Exclude<keyof ConfigurationFields, FixedField | "externalProviders">
  ]?: ConfigurationFields[Key] | undefined;
} & {
  externalProviders?: NonNullable<ConfigurationFields["externalProviders"]>;
} & Partial<Record<FixedField, never>>;
