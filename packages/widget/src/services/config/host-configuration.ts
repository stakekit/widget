import { Equal, Result } from "effect";

import {
  mountFixedFields,
  walletTopologyFields,
  type YieldWidgetConfiguration,
} from "../../domain/configuration/contract.ts";
import type { ConfigurationIssue } from "../../domain/host-events/contract.ts";
import {
  decodeHostConfiguration,
  type HostConfigurationWarning,
  type InvalidHostConfiguration,
  type InvalidHostConfigurationIssue,
} from "./host-decode.ts";
import { decodeInitParams, type InitParams } from "./init-params.ts";
import type { WidgetConfig } from "./widget-config-model.ts";
import { type ConnectContext, normalizeWidgetConfig } from "./widget-config.ts";

/**
 * The Host Configuration fields of `<yield-widget>`, one property each (spec
 * §2): 0.0.x's `SKAppProps` without `theme`, `dashboardVariant`, `tracking`,
 * `onMountAnimationComplete`, `portalContainer`, `chainModal` and `children`.
 */
export const hostConfigurationFields = [
  "apiKey",
  "appearance",
  "baseUrl",
  "borrowApiUrl",
  "borrowEnabled",
  "borrowMarketsScope",
  "chainIconMapping",
  "customTranslations",
  "disableAutoScrollToTop",
  "disableInitLayoutAnimation",
  "disableInjectedProviderDiscovery",
  "disableResizingInputFontSize",
  "externalProviders",
  "hideAccountAndChainSelector",
  "hideChainSelector",
  "hideGasFee",
  "hideNetworkLogo",
  "initialChain",
  "institutionalWallets",
  "isSafe",
  "language",
  "layout",
  "mapWalletFn",
  "preferredTokenYieldsPerNetwork",
  "tokenIconMapping",
  "tonConnectManifestUrl",
  "validatorsConfig",
  "variant",
  "walletPolicy",
  "yieldCategoryOrder",
  "yieldGrouping",
  "yieldProviderOrder",
  "yieldsApiUrl",
] as const satisfies ReadonlyArray<keyof YieldWidgetConfiguration>;

export type HostConfigurationField = (typeof hostConfigurationFields)[number];

/** What a host has set, field by field; an unset field is `undefined`. */
export type HostConfiguration = {
  readonly [Key in HostConfigurationField]?:
    | YieldWidgetConfiguration[Key]
    | undefined;
};

/**
 * What a host wrote, field by field. A JavaScript host can write anything;
 * the check decodes it.
 */
export type HostInput = Readonly<
  Partial<Record<HostConfigurationField, unknown>>
>;

/**
 * Last accepted host fields and the original Widget Configuration and init
 * params. Fixed fields keep their mount values; wallet details stay live.
 */
export type MountedConfiguration = Readonly<{
  host: HostInput;
  configuration: WidgetConfig;
  initParams: InitParams;
}>;

export type ConfigurationCheck =
  | Readonly<{
      _tag: "Accepted";
      configuration: WidgetConfig;
      /** The mount's init params, decoded on the first accepted check. */
      initParams: InitParams;
      /** What applies: the request with the ignored changes undone. */
      host: HostInput;
      /** Dropped values and ignored changes (`yield-config-warning`). */
      warnings: ReadonlyArray<ConfigurationIssue>;
      /** Changes the widget cannot apply, kept out of `host` (`yield-config-error`). */
      errors: ReadonlyArray<ConfigurationIssue>;
    }>
  | Readonly<{
      _tag: "Rejected";
      issues: ReadonlyArray<ConfigurationIssue>;
    }>;

/**
 * Host Profile fields of the Wallet Topology: a `variant` change that changes
 * one keeps the wallets the Widget started with.
 */
const walletProfileFields = [
  "forcesInstitutionalWallets",
  "walletCatalogue",
] as const satisfies ReadonlyArray<keyof WidgetConfig["hostProfile"]>;

const variantWalletsWarning: ConfigurationIssue = {
  path: "variant",
  message:
    "changes the wallets, which are read when the wallets start; replace the element to change them",
};

const mountFixedMessage = "is read at mount; replace the element to change it";
const walletTopologyMessage =
  "is read when the wallets start; replace the element to change it";

type SemanticIssue = Exclude<
  InvalidHostConfigurationIssue,
  "borrow-provider-capability-missing" | "host-configuration-decode-failed"
>;

const semanticIssues: Record<SemanticIssue, ConfigurationIssue> = {
  "borrow-requires-category-grouping": {
    path: "yieldGrouping",
    message: 'Borrow needs yieldGrouping "category"',
  },
  "borrow-requires-dashboard": {
    path: "layout",
    message: 'Borrow needs layout "dashboard"',
  },
  "institutional-wallets-with-external-provider": {
    path: "externalProviders",
    message: "institutional wallets cannot be combined with externalProviders",
  },
};

/** A decode failure names only the paths; a semantic issue says what is wrong. */
const issuesOf = (
  error: InvalidHostConfiguration
): ReadonlyArray<ConfigurationIssue> => {
  const semantic = error.issues.flatMap((issue) => {
    switch (issue) {
      case "host-configuration-decode-failed":
        return [];
      // Its paths name each Borrow callback the external provider lacks.
      case "borrow-provider-capability-missing":
        return error.issuePaths.map((path) => ({
          path,
          message: "Borrow needs this external provider function",
        }));
      default:
        return [semanticIssues[issue]];
    }
  });
  return semantic.length === 0
    ? error.issuePaths.map((path) => ({ path, message: "invalid value" }))
    : semantic;
};

const warningOf = (warning: HostConfigurationWarning): ConfigurationIssue => {
  switch (warning._tag) {
    case "Appearance":
      // The decode names a value inside `appearance`, or `appearance` itself.
      return {
        path:
          warning.path === "appearance"
            ? warning.path
            : `appearance.${warning.path}`,
        message: "invalid value dropped",
      };
    case "UnknownNetworkKey":
      return {
        path: `${warning.field}.${warning.key}`,
        message: "not a network; entry dropped",
      };
    case "InvalidEntry":
      return {
        path: `${warning.field}.${warning.path}`,
        message: "invalid value dropped",
      };
  }
};

/**
 * Checks a whole Host Configuration at once (spec §2), so a cross-field rule
 * never sees half of a batched update, and applies the read tiers against the
 * configuration the Widget Instance mounted with:
 *
 * - a changed mount-fixed or Wallet Topology field keeps its mount value, with
 *   a warning;
 * - adding or removing `externalProviders` is an error, and the last value
 *   stays;
 * - an invalid update is rejected whole; the caller keeps what it applied.
 *
 * The first accepted check reads `connect`: Ledger Live mode and the init
 * params (spec §7). Later checks keep the mount's.
 */
export const checkHostConfiguration = (
  requested: HostInput,
  mounted: MountedConfiguration | undefined,
  connect: ConnectContext
): ConfigurationCheck => {
  const warnings: Array<ConfigurationIssue> = [];
  const errors: Array<ConfigurationIssue> = [];
  const host: Partial<Record<HostConfigurationField, unknown>> = {
    ...requested,
  };

  if (mounted !== undefined) {
    for (const field of mountFixedFields) {
      if (!Equal.equals(requested[field], mounted.host[field])) {
        warnings.push({ path: field, message: mountFixedMessage });
        host[field] = mounted.host[field];
      }
    }
    for (const field of walletTopologyFields) {
      if (!Equal.equals(requested[field], mounted.host[field])) {
        warnings.push({ path: field, message: walletTopologyMessage });
        host[field] = mounted.host[field];
      }
    }
    if (
      (requested.externalProviders === undefined) !==
      (mounted.host.externalProviders === undefined)
    ) {
      errors.push({
        path: "externalProviders",
        message:
          "cannot be added or removed after mount; replace the element to change it",
      });
      host.externalProviders = mounted.host.externalProviders;
    }
  }

  const decoded = decodeHostConfiguration(host);
  if (Result.isFailure(decoded)) {
    return {
      _tag: "Rejected",
      issues: [...errors, ...issuesOf(decoded.failure)],
    };
  }
  const configuration = normalizeWidgetConfig(
    decoded.success.configuration,
    mounted?.configuration.isLedgerLive ?? connect.isLedgerLive
  );
  const changesWallets =
    mounted !== undefined &&
    walletProfileFields.some(
      (field) =>
        configuration.hostProfile[field] !==
        mounted.configuration.hostProfile[field]
    );
  return {
    _tag: "Accepted",
    configuration,
    initParams:
      mounted?.initParams ??
      decodeInitParams({
        externalProviderInitToken: configuration.externalProviders?.initToken,
        href: connect.href,
      }),
    host,
    warnings: [
      ...warnings,
      ...(changesWallets ? [variantWalletsWarning] : []),
      ...decoded.success.warnings.map(warningOf),
    ],
    errors,
  };
};
