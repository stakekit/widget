import { Equal, Result } from "effect";

import {
  type DecodedHostConfiguration,
  decodeHostConfiguration,
  type HostConfigurationWarning,
  type InvalidHostConfiguration,
  type InvalidHostConfigurationIssue,
  type MountFixedHostSettings,
} from "#legacy/services/config/widget-config-boundary.ts";

import type { ConfigurationIssue } from "../host-events/host-events.ts";

/** The old package's Host Configuration, which the legacy decode reads. */
type LegacyHostConfiguration = Parameters<typeof decodeHostConfiguration>[0];

/**
 * The Host Configuration fields of `<yield-widget>`, one property each (spec
 * §2): today's `SKAppProps` without `theme`, `dashboardVariant`, `tracking`,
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
] as const satisfies ReadonlyArray<keyof LegacyHostConfiguration>;

export type HostConfigurationField = (typeof hostConfigurationFields)[number];

type LegacyExternalProviders = NonNullable<
  LegacyHostConfiguration["externalProviders"]
>;

/**
 * A host wallet without the bare-string results this major removes (spec
 * §2): `sendTransaction` and `signMessage` resolve to tagged results only.
 */
type HostWallet<Wallet> = Wallet extends {
  readonly sendTransaction: (...args: infer Args) => Promise<infer Sent>;
  readonly signMessage: (message: string) => Promise<infer Signed>;
}
  ? Omit<Wallet, "sendTransaction" | "signMessage"> & {
      sendTransaction(...args: Args): Promise<Exclude<Sent, string>>;
      signMessage: (message: string) => Promise<Exclude<Signed, string>>;
    }
  : never;

type HostExternalProviders<Providers> = Providers extends {
  readonly provider: infer Wallet;
}
  ? Omit<Providers, "provider"> & { readonly provider: HostWallet<Wallet> }
  : never;

/** What a host has set, field by field; an unset field is `undefined`. */
export type HostConfiguration = {
  readonly [Key in HostConfigurationField]?:
    | (Key extends "externalProviders"
        ? HostExternalProviders<LegacyExternalProviders>
        : LegacyHostConfiguration[Key])
    | undefined;
};

/**
 * The checked Widget Configuration the root renders. Until 05 copies and
 * reshapes the configuration service, this is the old package's decode.
 */
export type WidgetConfiguration = DecodedHostConfiguration;

/**
 * What a host wrote, field by field. A JavaScript host can write anything;
 * the check decodes it.
 */
export type HostInput = Readonly<
  Partial<Record<HostConfigurationField, unknown>>
>;

/** The Host Configuration and Widget Configuration a Widget Instance mounted with. */
export type MountedConfiguration = Readonly<{
  host: HostInput;
  configuration: WidgetConfiguration;
}>;

export type ConfigurationCheck =
  | Readonly<{
      _tag: "Accepted";
      configuration: WidgetConfiguration;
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
 * Read at mount (ADR draft 0004): the Application API Identity and Borrow
 * enablement. A later change keeps the mount value.
 */
const mountFixedFields = [
  "apiKey",
  "baseUrl",
  "borrowApiUrl",
  "borrowEnabled",
  "yieldsApiUrl",
] as const satisfies ReadonlyArray<
  HostConfigurationField & keyof MountFixedHostSettings
>;

/**
 * Read at Wallet Bootstrap: the host fields of today's Wallet Topology
 * (`WidgetWalletSnapshot`). A later change keeps the mount value.
 */
const walletTopologyFields = [
  "chainIconMapping",
  "disableInjectedProviderDiscovery",
  "institutionalWallets",
  "isSafe",
  "mapWalletFn",
  "tonConnectManifestUrl",
  "walletPolicy",
] as const satisfies ReadonlyArray<HostConfigurationField>;

const mountFixedMessage = "is read at mount; replace the element to change it";
const walletTopologyMessage =
  "is read when the wallets start; replace the element to change it";

type SemanticIssue = Exclude<
  InvalidHostConfigurationIssue,
  "host-configuration-decode-failed"
>;

const semanticIssues: Record<SemanticIssue, ConfigurationIssue> = {
  "borrow-provider-capability-missing": {
    path: "externalProviders.provider",
    message:
      "Borrow needs an external provider with sendBorrowTransaction and signTypedData",
  },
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
  "zerion-chain-modal-missing": {
    path: "variant",
    message: "the Zerion variant needs a chain-picker slot",
  },
};

/** A decode failure names only the paths; a semantic issue says what is wrong. */
const issuesOf = (
  error: InvalidHostConfiguration
): ReadonlyArray<ConfigurationIssue> => {
  const semantic = error.issues.flatMap((issue) =>
    issue === "host-configuration-decode-failed" ? [] : [semanticIssues[issue]]
  );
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
    case "Theme":
      return { path: "theme", message: "not a Host Configuration field" };
  }
};

/**
 * Today's `chainModal` is the `chain-picker` slot (spec §2), which a host may
 * leave empty: the built-in picker is its fallback. The legacy decode still
 * requires a `chainModal` for Zerion; this stand-in satisfies it, and is never
 * rendered.
 */
const slotChainModal = () => null;

const decode = (
  host: HostInput,
  mountFixed: MountFixedHostSettings | undefined
) => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- host values are unchecked input; the legacy decode checks each field as unknown.
  const legacy = {
    ...host,
    ...(host.variant === "zerion" && { chainModal: slotChainModal }),
  } as LegacyHostConfiguration;
  return decodeHostConfiguration(legacy, mountFixed);
};

/**
 * Checks a whole Host Configuration at once (spec §2), so a cross-field rule
 * never sees half of a batched update, and applies the read tiers against the
 * configuration the Widget Instance mounted with:
 *
 * - a changed mount-fixed or Wallet Topology field keeps its mount value, with
 *   a warning;
 * - adding or removing `externalProviders` is an error, and the mount value
 *   stays;
 * - an invalid update is rejected whole; the caller keeps what it applied.
 */
export const checkHostConfiguration = (
  requested: HostInput,
  mounted: MountedConfiguration | undefined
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

  const { configuration: mountedConfiguration } = mounted ?? {};
  const decoded = decode(
    host,
    mountedConfiguration && {
      apiKey: mountedConfiguration.apiKey,
      baseUrl: mountedConfiguration.baseUrl,
      borrowApiUrl: mountedConfiguration.borrowApiUrl,
      borrowEnabled: mountedConfiguration.borrowEnabled,
      yieldsApiUrl: mountedConfiguration.yieldsApiUrl,
    }
  );
  if (Result.isFailure(decoded)) {
    return {
      _tag: "Rejected",
      issues: [...errors, ...issuesOf(decoded.failure)],
    };
  }
  return {
    _tag: "Accepted",
    configuration: decoded.success.configuration,
    host,
    warnings: [...warnings, ...decoded.success.warnings.map(warningOf)],
    errors,
  };
};
