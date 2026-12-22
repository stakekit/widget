import { Equal, Result, Struct } from "effect";
import { dedupe } from "effect/Array";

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
type RequestedFields = Partial<Record<HostConfigurationField, unknown>>;
export type HostInput = Readonly<RequestedFields>;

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
      /**
       * What the widget cannot apply (`yield-config-error`): adding or
       * removing the host wallet, kept out of `host`, or a host wallet
       * without a chain the widget supports.
       */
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

const supportedChainsPath = "externalProviders.supportedChainIds";

/**
 * The host wallet names no chain the widget supports. The wallet still
 * applies, on an unsupported network: keeping the last one would show, and
 * ask to sign with, an account the host may have left.
 */
const noSupportedChainError: ConfigurationIssue = {
  path: supportedChainsPath,
  message: "names no chain the widget supports",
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

const missingApiKeyMessage =
  "not received; set it in the browser, as React sets no properties while hydrating server-rendered HTML";

/**
 * A decode failure names only the paths, and an API key the host never set; a
 * semantic issue says what is wrong.
 */
const issuesOf = (
  error: InvalidHostConfiguration,
  host: HostInput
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
    ? error.issuePaths.map((path) => ({
        path,
        message:
          path === "apiKey" && host.apiKey === undefined
            ? missingApiKeyMessage
            : "invalid value",
      }))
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
    case "UnsupportedChain":
      return {
        path: supportedChainsPath,
        message: `${warning.chainId} is not a chain the widget supports; entry dropped`,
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
 * - an `externalProviders` without a chain the widget supports applies, with
 *   an error;
 * - an invalid request is rejected whole; the caller keeps what it applied and
 *   checks the request again with the next write.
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
  const host: RequestedFields = { ...requested };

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
      issues: [...errors, ...issuesOf(decoded.failure, host)],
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
    errors:
      configuration.externalProviders?.supportedChainIds?.length === 0
        ? [...errors, noSupportedChainError]
        : errors,
  };
};

/** What a notice shown without a Widget Configuration takes from the host. */
export type HostPresentation = Pick<
  WidgetConfig,
  "appearance" | "hostProfile" | "language" | "layout"
>;

const presentationFields = [
  "appearance",
  "language",
  "layout",
  "variant",
] as const satisfies ReadonlyArray<HostConfigurationField>;

const fixedFields = new Set<HostConfigurationField>([
  ...mountFixedFields,
  ...walletTopologyFields,
]);

type HostConfigurationFlush =
  | Omit<Extract<ConfigurationCheck, { _tag: "Accepted" }>, "host">
  | Readonly<{
      _tag: "Rejected";
      initial: boolean;
      issues: ReadonlyArray<ConfigurationIssue>;
    }>;

/** One write: a property's or attribute's, or an `update()` patch. */
type Write = Readonly<{ fields: HostInput; patch: boolean }>;

/**
 * What makes fields invalid whatever they are applied to: a value that does
 * not decode, or fields that contradict each other.
 */
const ownIssuesOf = (fields: HostInput): ReadonlyArray<ConfigurationIssue> => {
  const host = { apiKey: "patch", ...fields };
  const decoded = decodeHostConfiguration(host);
  return Result.isFailure(decoded) ? issuesOf(decoded.failure, host) : [];
};

/**
 * The presentation a rejected request asks for: each of its fields is read
 * alone, and one that is invalid itself keeps its default.
 */
export const rejectedPresentation = (
  requested: HostInput
): HostPresentation => {
  const fields = presentationFields.filter(
    (field) => ownIssuesOf({ [field]: requested[field] }).length === 0
  );
  const { configuration } = Result.getOrThrow(
    decodeHostConfiguration({
      apiKey: "presentation",
      ...Struct.pick(requested, fields),
    })
  );
  return normalizeWidgetConfig(configuration, false);
};

/**
 * One element's requested fields: they survive disconnection, and an update
 * the check rejects. The Widget Instance keeps what it last accepted, and the
 * next write is checked with everything the host asked for. A write that can
 * never apply is discarded and reported, and the rest is checked without it.
 * Each Widget Instance gets its own connection context, accepted inputs and
 * warning history.
 */
export class HostConfigurationStore {
  #requested: HostInput = {};
  /** Why the batch's objects and patches that are invalid as writes are. */
  #invalidWrites: Array<ConfigurationIssue> = [];
  /** The request before the batch's first patch, and the writes from it on. */
  #beforeWrites: HostInput = {};
  #writes: Array<Write> = [];
  #connect: ConnectContext | undefined;
  #mounted: MountedConfiguration | undefined;
  readonly #reported = new Set<string>();
  /** Whether the accepted host wallet has no chain the widget supports. */
  #noSupportedChain = false;
  readonly #readConnect: () => ConnectContext;

  constructor(readConnect: () => ConnectContext) {
    this.#readConnect = readConnect;
  }

  read(field: HostConfigurationField): unknown {
    return this.#requested[field];
  }

  snapshot(): HostInput {
    return { ...this.#requested };
  }

  write(field: HostConfigurationField, value: unknown): void {
    this.#apply({ fields: { [field]: value }, patch: false });
  }

  #apply(write: Write): void {
    if (write.patch || this.#writes.length > 0) {
      if (this.#writes.length === 0) this.#beforeWrites = this.#requested;
      this.#writes.push(write);
    }
    this.#requested = { ...this.#requested, ...write.fields };
  }

  /** An object or patch that is invalid as a write leaves nothing behind. */
  writeFields(source: "config" | "update", value: HostInput): void {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      this.#invalidWrites.push({
        path: source,
        message: "expected a configuration object",
      });
      return;
    }
    const fields = hostConfigurationFields.filter((field) =>
      Object.hasOwn(value, field)
    );
    const written: HostInput = Struct.pick(value, fields);
    if (source === "config") {
      this.#requested = written;
      this.#invalidWrites = [];
      this.#writes = [];
      return;
    }
    const fixed = fields.find((field) => fixedFields.has(field));
    if (fixed !== undefined) {
      this.#invalidWrites.push({
        path: fixed,
        message: "not a live field; use config instead",
      });
      return;
    }
    this.#apply({ fields: written, patch: true });
  }

  /** Takes the patches invalid by themselves out of the request: their issues. */
  #discardInvalidPatches(
    writes: ReadonlyArray<Write>
  ): ReadonlyArray<ConfigurationIssue> {
    const checked = writes.map((write) => ({
      fields: write.fields,
      issues: write.patch ? ownIssuesOf(write.fields) : [],
    }));
    const issues = checked.flatMap((write) => write.issues);
    if (issues.length > 0) {
      this.#requested = checked.reduce<HostInput>(
        (requested, write) =>
          write.issues.length > 0
            ? requested
            : { ...requested, ...write.fields },
        this.#beforeWrites
      );
    }
    return issues;
  }

  /**
   * A rejected request is kept for the next write to complete, but for adding
   * or removing the host wallet, which can never apply.
   */
  #keepHostWalletPresence(): void {
    if (this.#mounted === undefined) return;
    const { externalProviders } = this.#mounted.host;
    if (
      (this.#requested.externalProviders === undefined) !==
      (externalProviders === undefined)
    ) {
      this.#requested = { ...this.#requested, externalProviders };
    }
  }

  flush(): HostConfigurationFlush {
    // Capture even on an invalid first batch: recovery is not a reconnect.
    const connect = (this.#connect ??= this.#readConnect());
    const invalidWrites = this.#invalidWrites;
    this.#invalidWrites = [];
    const writes = this.#writes;
    this.#writes = [];
    const whole = checkHostConfiguration(
      this.#requested,
      this.#mounted,
      connect
    );
    const invalidPatches =
      whole._tag === "Rejected" ? this.#discardInvalidPatches(writes) : [];
    const check =
      invalidPatches.length === 0
        ? whole
        : checkHostConfiguration(this.#requested, this.#mounted, connect);
    const discarded = [...invalidWrites, ...invalidPatches];
    if (check._tag === "Rejected") {
      this.#keepHostWalletPresence();
      return {
        _tag: "Rejected",
        initial: this.#mounted === undefined,
        issues: dedupe([...discarded, ...check.issues]),
      };
    }

    const { host, configuration, initParams, errors, warnings } = check;
    // Ignored fields still read back as requested. Provider presence is the
    // exception: restore the latest accepted wallet, not the initial one.
    if (errors.length > 0) {
      const { externalProviders } = host;
      this.#requested = { ...this.#requested, externalProviders };
    }
    this.#mounted = {
      host,
      configuration: this.#mounted?.configuration ?? configuration,
      initParams,
    };
    // Reported once while it lasts: no later write is at fault.
    const reportedNoSupportedChain = this.#noSupportedChain;
    this.#noSupportedChain = errors.includes(noSupportedChainError);
    return {
      _tag: "Accepted",
      configuration,
      initParams,
      errors: dedupe([
        ...discarded,
        ...(reportedNoSupportedChain
          ? errors.filter((error) => error !== noSupportedChainError)
          : errors),
      ]),
      warnings:
        warnings.length === 0
          ? warnings
          : warnings.filter((warning) => this.#isNew(warning)),
    };
  }

  #isNew(warning: ConfigurationIssue) {
    const key = `${warning.path}\n${warning.message}`;
    if (this.#reported.has(key)) return false;
    this.#reported.add(key);
    return true;
  }

  reset(): void {
    this.#connect = undefined;
    this.#mounted = undefined;
    this.#reported.clear();
    this.#noSupportedChain = false;
  }
}
