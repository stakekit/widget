import {
  Context,
  Effect,
  Equal,
  Stream,
  Struct,
  SubscriptionRef,
} from "effect";

import type { YieldCategory } from "../../domain/earn/contract.ts";
import { validatorAddressIdentities } from "../../domain/earn/validator.ts";
import {
  type ValidatorsConfig,
  yieldCategories,
} from "../../domain/earn/yield.ts";
import { Network } from "../../domain/network/network.ts";
import { config } from "../../shared/config/widget-defaults.ts";
import { type DecodedHostConfiguration, hostLayout } from "./host-decode.ts";
import { type HostProfile, variantHostProfiles } from "./host-profile.ts";
import type { InitParams } from "./init-params.ts";
import type { WidgetConfig, WidgetLayout } from "./widget-config-model.ts";

/** What a Widget Instance reads once, when the element connects. */
export type ConnectContext = Readonly<{
  /** The document URL the init params come from (spec §7). */
  href: string;
  /** Ledger Live mode: `?embed` on the document URL. */
  isLedgerLive: boolean;
}>;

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

/** A decoded Host Configuration with every default applied. */
export const normalizeWidgetConfig = (
  host: DecodedHostConfiguration,
  isLedgerLive: boolean
): WidgetConfig => {
  const layout = hostLayout(host);
  const variant = host.variant ?? "default";
  const yieldGrouping =
    host.yieldGrouping ?? (layout === "Dashboard" ? "category" : "flat");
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
  return {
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
    earnCategoryGrouping:
      layout === "Dashboard" && yieldGrouping === "category",
    yieldCategoryOrder,
    disableAutoScrollToTop: host.disableAutoScrollToTop ?? false,
    disableInitLayoutAnimation: host.disableInitLayoutAnimation ?? false,
    disableInjectedProviderDiscovery:
      host.disableInjectedProviderDiscovery ?? false,
    disableResizingInputFontSize: host.disableResizingInputFontSize ?? false,
    ...(externalProviders && {
      externalProviders: {
        ...externalProviders,
        ...(externalProviders.supportedChainIds && {
          supportedChainIds: [
            ...new Set(externalProviders.supportedChainIds),
          ].sort((first, second) => first - second),
        }),
      },
    }),
    hideAccountAndChainSelector: host.hideAccountAndChainSelector ?? false,
    hideChainSelector: host.hideChainSelector ?? false,
    hideGasFee: host.hideGasFee ?? false,
    hideNetworkLogo: host.hideNetworkLogo ?? false,
    hostProfile: resolveHostProfile(variant, layout),
    institutionalWallets: host.institutionalWallets ?? false,
    isLedgerLive,
    isSafe: host.isSafe ?? false,
    layout,
    mapWalletFn: host.mapWalletFn,
    mountAnimationStartsFinished:
      layout === "Dashboard" ||
      (host.disableInitLayoutAnimation === undefined && config.env.isTestMode),
    ...(host.preferredTokenYieldsPerNetwork !== undefined && {
      preferredTokenYieldsPerNetwork: host.preferredTokenYieldsPerNetwork,
    }),
    tokenIconMapping: host.tokenIconMapping,
    validatorsConfig,
    variant,
    yieldGrouping,
    yieldProviderOrder: host.yieldProviderOrder ?? {},
    yieldsApiUrl: host.yieldsApiUrl ?? config.env.yieldsApiUrl,
  };
};

/**
 * The Widget Configuration of one Widget Instance (spec §4): the authority
 * for the checked configuration. The element applies each accepted Host
 * Configuration; the root subscribes to `values` and shares them.
 */
export class WidgetConfigService extends Context.Service<
  WidgetConfigService,
  {
    readonly current: Effect.Effect<WidgetConfig>;
    /** The current configuration, then each change. */
    readonly values: Stream.Stream<WidgetConfig>;
    readonly apply: (configuration: WidgetConfig) => Effect.Effect<void>;
    /** Decoded once at connect (spec §7); later URL changes are ignored. */
    readonly initParams: InitParams;
  }
>()("@stakekit/widget/services/config/widget-config/WidgetConfigService") {
  static readonly make = Effect.fn("WidgetConfigService.make")(function* (
    initial: WidgetConfig,
    initParams: InitParams
  ) {
    const state = yield* SubscriptionRef.make(initial);
    return WidgetConfigService.of({
      current: SubscriptionRef.get(state),
      values: SubscriptionRef.changes(state).pipe(
        Stream.changesWith((previous, next) => Equal.equals(previous, next))
      ),
      apply: (configuration) => SubscriptionRef.set(state, configuration),
      initParams,
    });
  });
}
