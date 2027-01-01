import {
  Context,
  Effect,
  Equal,
  Stream,
  Struct,
  SubscriptionRef,
} from "effect";

import type { YieldCategory } from "../../domain/earn/contract.ts";
import type { ValidatorsConfig } from "../../domain/earn/validator-policy.ts";
import { validatorAddressIdentities } from "../../domain/earn/validator.ts";
import { yieldCategories } from "../../domain/earn/yield.ts";
import { Network } from "../../domain/network/network.ts";
import { config } from "../../shared/config/widget-defaults.ts";
import type { ExternalProviderSnapshot } from "./external-provider-snapshot.ts";
import { type DecodedHostConfiguration, hostLayout } from "./host-decode.ts";
import { type HostProfile, variantHostProfiles } from "./host-profile.ts";
import type { InitParams } from "./init-params.ts";
import type {
  LayoutConfig,
  WidgetConfig,
  WidgetLayout,
} from "./widget-config-model.ts";

/** What a Widget Instance reads once, when the element connects. */
export type ConnectContext = Readonly<{
  /** The document URL the init params come from (spec §7). */
  href: string;
  /** Ledger Live mode: `embed=true` or `embed=1` on the document URL. */
  isLedgerLive: boolean;
}>;

/** What the document at `href` says as the element connects. */
export const connectContextAt = (href: string): ConnectContext => {
  const embed = new URL(href).searchParams.get("embed");
  return { href, isLedgerLive: embed === "true" || embed === "1" };
};

/** The Dashboard Layout condenses the Earn presentation of every variant. */
const resolveHostProfile = (
  variant: WidgetConfig["variant"],
  layout: WidgetLayout
): HostProfile => {
  const profile = variantHostProfiles[variant];
  return layout === "Dashboard" && !profile.earnPresentation.condensed
    ? {
        ...profile,
        earnPresentation: { ...profile.earnPresentation, condensed: true },
      }
    : profile;
};

const layoutConfig = (
  host: DecodedHostConfiguration,
  layout: WidgetLayout
): LayoutConfig => {
  const yieldGrouping =
    host.yieldGrouping ?? (layout === "Dashboard" ? "category" : "flat");
  return {
    layout,
    earnCategoryGrouping:
      layout === "Dashboard" && yieldGrouping === "category",
    hostProfile: resolveHostProfile(host.variant ?? "default", layout),
    mountAnimationStartsFinished:
      layout === "Dashboard" ||
      (host.disableInitLayoutAnimation === undefined && config.env.isTestMode),
    yieldGrouping,
  };
};

type ConfigState = Readonly<{
  /** The latest configuration the element applied. */
  applied: WidgetConfig;
  /** The Layout kept while an Execution runs. */
  heldLayout: WidgetLayout | null;
}>;

/** The applied configuration, in the Layout held back if one is. */
const shown = ({ applied, heldLayout }: ConfigState): WidgetConfig =>
  heldLayout === null
    ? applied
    : { ...applied, ...applied.layouts[heldLayout] };

/** A `generic` provider's chains once each and in order; a raw one's are already. */
const orderedChains = (
  externalProviders: ExternalProviderSnapshot
): ExternalProviderSnapshot =>
  externalProviders.type === "raw" || !externalProviders.supportedChainIds
    ? externalProviders
    : {
        ...externalProviders,
        supportedChainIds: [
          ...new Set(externalProviders.supportedChainIds),
        ].sort((first, second) => first - second),
      };

/** A decoded Host Configuration with every default applied. */
export const normalizeWidgetConfig = (
  host: DecodedHostConfiguration,
  isLedgerLive: boolean
): WidgetConfig => {
  const yieldCategoryOrder: ReadonlyArray<YieldCategory> = [
    ...new Set([...(host.yieldCategoryOrder ?? []), ...yieldCategories]),
  ];
  const validatorPolicies = host.validatorsConfig ?? {};
  const validatorsConfig: ValidatorsConfig = new Map(
    [...Network.literals, "*" as const].flatMap((network) => {
      const validators = validatorPolicies[network];
      if (validators === undefined) return [];
      const policy = {
        ...(validators.allowed && {
          allowed: new Set(validatorAddressIdentities(validators.allowed)),
        }),
        ...(validators.blocked && {
          blocked: new Set(validatorAddressIdentities(validators.blocked)),
        }),
        mergePreferredWithDefault: validators.mergePreferredWithDefault ?? true,
        ...(validators.preferred && {
          preferred: validatorAddressIdentities(validators.preferred),
        }),
        preferredOnly: validators.preferredOnly ?? false,
        preferredOrder: validators.preferredOrder ?? "rewardRate",
      };
      return [[network, policy] as const];
    })
  );
  const { externalProviders } = host;
  const layouts = {
    ["Compact"]: layoutConfig(host, "Compact"),
    ["Dashboard"]: layoutConfig(host, "Dashboard"),
  };
  return {
    ...layouts[hostLayout(host)],
    ...Struct.pick(host, [
      "customTranslations",
      "initialChain",
      "language",
      "tonConnectManifestUrl",
      "walletPolicy",
    ]),
    apiKey: host.apiKey,
    appearance: host.appearance,
    baseUrl: host.baseUrl ?? config.env.apiUrl,
    borrowApiUrl: (host.borrowApiUrl ?? config.env.borrowApiUrl)
      .trim()
      .replace(/\/+$/, ""),
    borrowEnabled: host.borrowEnabled ?? false,
    borrowMarketsScope: host.borrowMarketsScope ?? "all",
    chainIconMapping: host.chainIconMapping,
    yieldCategoryOrder,
    disableAutoScrollToTop: host.disableAutoScrollToTop ?? false,
    disableInitLayoutAnimation: host.disableInitLayoutAnimation ?? false,
    disableInjectedProviderDiscovery:
      host.disableInjectedProviderDiscovery ?? false,
    disableResizingInputFontSize: host.disableResizingInputFontSize ?? false,
    ...(externalProviders && {
      externalProviders: orderedChains(externalProviders),
    }),
    hideAccountAndChainSelector: host.hideAccountAndChainSelector ?? false,
    hideChainSelector: host.hideChainSelector ?? false,
    hideGasFee: host.hideGasFee ?? false,
    hideNetworkLogo: host.hideNetworkLogo ?? false,
    institutionalWallets: host.institutionalWallets ?? false,
    isLedgerLive,
    isSafe: host.isSafe ?? false,
    layouts,
    mapWalletFn: host.mapWalletFn,
    ...(host.preferredTokenYieldsPerNetwork !== undefined && {
      preferredTokenYieldsPerNetwork: host.preferredTokenYieldsPerNetwork,
    }),
    tokenIconMapping: host.tokenIconMapping,
    validatorsConfig,
    variant: host.variant ?? "default",
    yieldProviderOrder: host.yieldProviderOrder ?? {},
    yieldsApiUrl: host.yieldsApiUrl ?? config.env.yieldsApiUrl,
  };
};

/**
 * The Widget Configuration of one Widget Instance (spec §4): the authority
 * for the checked configuration. The element applies each accepted Host
 * Configuration; the root subscribes to `values` and shares them. Both reads
 * give the configuration in the Layout shown: changing it would end an
 * Execution, so `holdLayout` keeps it while one runs.
 */
export class WidgetConfigService extends Context.Service<
  WidgetConfigService,
  {
    readonly current: Effect.Effect<WidgetConfig>;
    /** The current configuration, then each change. */
    readonly values: Stream.Stream<WidgetConfig>;
    readonly apply: (configuration: WidgetConfig) => Effect.Effect<void>;
    /**
     * Keeps the Layout shown now while `held`; the rest of an applied
     * configuration still takes effect. Released, the latest one applies.
     */
    readonly holdLayout: (held: boolean) => Effect.Effect<void>;
    /** Decoded once at connect (spec §7); later URL changes are ignored. */
    readonly initParams: InitParams;
  }
>()("@stakekit/widget/services/config/widget-config/WidgetConfigService") {
  static readonly make = Effect.fn("WidgetConfigService.make")(function* (
    initial: WidgetConfig,
    initParams: InitParams
  ) {
    const state = yield* SubscriptionRef.make<ConfigState>({
      applied: initial,
      heldLayout: null,
    });
    return WidgetConfigService.of({
      current: Effect.map(SubscriptionRef.get(state), shown),
      values: SubscriptionRef.changes(state).pipe(
        Stream.map(shown),
        Stream.changesWith((previous, next) => Equal.equals(previous, next))
      ),
      apply: (configuration) =>
        SubscriptionRef.update(state, (current) => ({
          ...current,
          applied: configuration,
        })),
      holdLayout: (held) =>
        SubscriptionRef.update(state, (current) => ({
          ...current,
          heldLayout: held ? shown(current).layout : null,
        })),
      initParams,
    });
  });
}
