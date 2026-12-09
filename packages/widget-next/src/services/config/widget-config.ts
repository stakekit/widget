import {
  Context,
  Effect,
  Equal,
  Layer,
  Stream,
  Struct,
  SubscriptionRef,
} from "effect";

import type { YieldCategory } from "#legacy/domain/earn/contract.ts";
import { validatorAddressIdentities } from "#legacy/domain/earn/validator.ts";
import {
  type ValidatorsConfig,
  yieldCategories,
} from "#legacy/domain/earn/yield.ts";
import { Network } from "#legacy/domain/network/network.ts";
import {
  type HostProfile,
  variantHostProfiles,
} from "#legacy/services/config/host-profile.ts";
import type {
  WidgetConfig as LegacyWidgetConfig,
  WidgetLayout,
} from "#legacy/services/config/widget-config-model.ts";
import { WidgetConfigService as LegacyWidgetConfigService } from "#legacy/services/config/widget-config.ts";
import type { InitParams } from "#legacy/services/wallet/init-params.ts";
import { config } from "#legacy/shared/config/widget-defaults.ts";

import { HostEvents, isSentTrackEvent } from "../host-events/host-events.ts";
import { type DecodedHostConfiguration, hostLayout } from "./host-decode.ts";

/**
 * The checked Widget Configuration (spec §4): the old package's model
 * without the fields this major removes (`tracking`,
 * `onMountAnimationComplete`, `portalContainer`, `chainModal`).
 */
export type WidgetConfig = Omit<
  LegacyWidgetConfig,
  "chainModal" | "onMountAnimationComplete" | "portalContainer" | "tracking"
>;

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
>()("@stakekit/widget-next/services/config/WidgetConfigService") {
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

  /**
   * The old package's configuration service over this one, for the services
   * read through `#legacy/services`. Tracking reaches the host as
   * `yield-track` and `yield-page-view` (spec §7).
   */
  static readonly legacyLayer = Layer.effect(
    LegacyWidgetConfigService,
    Effect.gen(function* () {
      const configuration = yield* WidgetConfigService;
      const hostEvents = yield* HostEvents;
      const tracking: LegacyWidgetConfig["tracking"] = {
        trackEvent: (event, properties = {}) => {
          if (isSentTrackEvent(event)) {
            hostEvents.dispatchUnsafe("yield-track", { event, properties });
          }
        },
        trackPageView: (page, properties = {}) =>
          hostEvents.dispatchUnsafe("yield-page-view", { page, properties }),
      };
      const toLegacy = (current: WidgetConfig): LegacyWidgetConfig => ({
        ...current,
        tracking,
      });
      return LegacyWidgetConfigService.of({
        current: Effect.map(configuration.current, toLegacy),
        values: Stream.map(configuration.values, toLegacy),
        // Only the element applies Host Configuration updates
        // (`WidgetConfigService.apply`); no `#legacy` service calls this.
        update: () =>
          Effect.die(
            new Error("Host Configuration updates go through the element")
          ),
      });
    })
  );
}
