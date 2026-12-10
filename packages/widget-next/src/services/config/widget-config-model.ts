import type { BorrowMarketsScope } from "../../domain/borrow/market.ts";
import type {
  SKColorRole,
  YieldWidgetConfiguration,
} from "../../domain/configuration/contract.ts";
import type { YieldCategory } from "../../domain/earn/contract.ts";
import type { YieldProviderOrder } from "../../domain/earn/yield-provider-order.ts";
import type {
  PreferredTokenYieldsPerNetwork,
  ValidatorsConfig,
} from "../../domain/earn/yield.ts";
import type { SupportedSKChainIds } from "../../domain/wallet/chain-ids.ts";
import type { WalletPolicy } from "../../domain/wallet/wallet-policy.ts";
import type { ExternalProviderSnapshot } from "./external-provider-snapshot.ts";
import type { HostProfile, WidgetVariant } from "./host-profile.ts";

type YieldGrouping = "flat" | "category";

/** Which shell and route tree the Widget renders. */
export type WidgetLayout = "Compact" | "Dashboard";

/** The color scheme the host asks for; `system` follows the OS preference. */
type WidgetColorScheme = "light" | "dark" | "system";

type CssValues<Key extends string> = Readonly<Partial<Record<Key, string>>>;

/**
 * The host's Appearance: the color scheme and the CSS values set over the
 * Design System's defaults.
 */
export type WidgetAppearance = Readonly<{
  colorScheme: WidgetColorScheme;
  colors: Readonly<{
    light: CssValues<SKColorRole>;
    dark: CssValues<SKColorRole>;
  }>;
  radius: CssValues<"badge" | "control" | "card" | "overlay" | "shell">;
  controlHeight: CssValues<"sm" | "md" | "lg">;
  font: CssValues<"sans" | "mono">;
  fontWeight: CssValues<"regular" | "medium" | "semibold">;
}>;

type WidgetLanguage = "en" | "fr";

type TranslationTree = Readonly<{
  [key: string]: string | TranslationTree;
}>;

type CustomTranslations = Partial<
  Record<WidgetLanguage, { readonly translation: TranslationTree }>
>;

export type WidgetConfig = {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly borrowApiUrl: string;
  readonly borrowEnabled: boolean;
  readonly appearance: WidgetAppearance;
  readonly borrowMarketsScope: BorrowMarketsScope;
  readonly chainIconMapping?: YieldWidgetConfiguration["chainIconMapping"];
  readonly customTranslations?: CustomTranslations;
  readonly yieldCategoryOrder: ReadonlyArray<YieldCategory>;
  readonly disableAutoScrollToTop: boolean;
  readonly disableInitLayoutAnimation: boolean;
  readonly disableInjectedProviderDiscovery: boolean;
  readonly disableResizingInputFontSize: boolean;
  /** Earn groups yields into category tabs; only the Dashboard Layout has them. */
  readonly earnCategoryGrouping: boolean;
  readonly externalProviders?: ExternalProviderSnapshot;
  readonly hideAccountAndChainSelector: boolean;
  readonly hideChainSelector: boolean;
  readonly hideGasFee: boolean;
  readonly hideNetworkLogo: boolean;
  /** Capabilities resolved once from `variant` and `layout`. */
  readonly hostProfile: HostProfile;
  readonly initialChain?: SupportedSKChainIds;
  readonly institutionalWallets: boolean;
  readonly isLedgerLive: boolean;
  readonly isSafe: boolean;
  /** The public `layout`. */
  readonly layout: WidgetLayout;
  readonly language?: WidgetLanguage;
  readonly mapWalletFn?: YieldWidgetConfiguration["mapWalletFn"];
  readonly mountAnimationStartsFinished: boolean;
  readonly preferredTokenYieldsPerNetwork?: PreferredTokenYieldsPerNetwork;
  readonly tokenIconMapping?: YieldWidgetConfiguration["tokenIconMapping"];
  readonly tonConnectManifestUrl?: string;
  readonly validatorsConfig: ValidatorsConfig;
  readonly variant: WidgetVariant;
  readonly walletPolicy?: WalletPolicy;
  /** Defaults to `"category"` in the Dashboard Layout, else `"flat"`. */
  readonly yieldGrouping: YieldGrouping;
  readonly yieldProviderOrder: YieldProviderOrder;
  readonly yieldsApiUrl: string;
};
