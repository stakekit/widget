import { Equal, Option, Predicate, Result, Struct } from "effect";
import { dedupe } from "effect/Array";

import {
  mountFixedFields,
  walletTopologyFields,
  type YieldWidgetConfiguration,
} from "../../domain/configuration/contract.ts";
import type { ConfigurationIssue } from "../../domain/host-events/contract.ts";
import { addressIdentity } from "../../domain/identity/identifiers.ts";
import {
  decodeHostConfiguration,
  decodeWalletAccount,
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
const supportedNetworksPath = "externalProviders.supportedNetworks";

/**
 * The host wallet names no chain the widget supports. The wallet still
 * applies, on an unsupported network: keeping the last one would show, and
 * ask to sign with, an account the host may have left.
 */
const noSupportedChainErrors = {
  generic: {
    path: supportedChainsPath,
    message: "names no chain the widget supports",
  },
  raw: {
    path: supportedNetworksPath,
    message: "names no network the widget supports",
  },
} as const satisfies Record<
  NonNullable<WidgetConfig["externalProviders"]>["type"],
  ConfigurationIssue
>;

const isNoSupportedChainError = (error: ConfigurationIssue) =>
  error === noSupportedChainErrors.generic ||
  error === noSupportedChainErrors.raw;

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
  "borrow-with-raw-external-provider": {
    path: "externalProviders.type",
    message: 'Borrow needs an external provider of type "generic"',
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
    case "UnsupportedNetwork":
      return {
        path: supportedNetworksPath,
        message: `${warning.network} is not a network the widget supports; entry dropped`,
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
 * - an invalid request is rejected whole; the caller keeps what it applied, but
 *   for the host wallet, and checks the request again with the next write.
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
  const { externalProviders } = configuration;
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
        externalProviderInitToken: externalProviders?.initToken,
        href: connect.href,
      }),
    host,
    warnings: [
      ...warnings,
      ...(changesWallets ? [variantWalletsWarning] : []),
      ...decoded.success.warnings.map(warningOf),
    ],
    errors:
      externalProviders?.supportedChainIds?.length === 0
        ? [...errors, noSupportedChainErrors[externalProviders.type]]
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

type AcceptedConfiguration = Extract<ConfigurationCheck, { _tag: "Accepted" }>;

/**
 * An invalid request is Accepted too when its host wallet applies without the
 * rest: `errors` then says what makes the request invalid.
 */
type HostConfigurationFlush =
  | Omit<AcceptedConfiguration, "host">
  | Readonly<{
      _tag: "Rejected";
      initial: boolean;
      issues: ReadonlyArray<ConfigurationIssue>;
    }>;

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

/** The last accepted inputs, and the configuration they gave. */
type AppliedConfiguration = MountedConfiguration &
  Readonly<{ applied: WidgetConfig }>;

/**
 * The last host wallet once an invalid one replaces it: disconnected, as the
 * host may have left its account, unless the invalid one still names that
 * account and network. EVM addresses compare case-insensitively, others exactly.
 */
const afterInvalidWallet = <Wallet extends object>(
  last: Wallet,
  invalid: unknown
): Wallet => {
  const stays = Option.exists(
    decodeWalletAccount(last),
    (from) =>
      from.currentAddress === "" ||
      Option.exists(
        decodeWalletAccount(invalid),
        (to) =>
          addressIdentity(to.currentAddress) ===
            addressIdentity(from.currentAddress) &&
          to.currentChain === from.currentChain &&
          to.currentNetwork === from.currentNetwork
      )
  );
  return stays ? last : { ...last, currentAddress: "" };
};

/**
 * The last accepted configuration with the host wallet of an invalid request,
 * or `undefined` when that changes nothing. The wallet never waits for the
 * other fields: keeping the last one would show, and ask to sign with, an
 * account the host may have left.
 */
const checkWalletAlone = (
  wallet: unknown,
  mounted: AppliedConfiguration,
  connect: ConnectContext
): AcceptedConfiguration | undefined => {
  const { applied, host, initParams } = mounted;
  const last = applied.externalProviders;
  if (last === undefined || !Predicate.isObject(host.externalProviders)) {
    return undefined;
  }
  const check = checkHostConfiguration(
    { ...host, externalProviders: wallet },
    mounted,
    connect
  );
  if (check._tag === "Accepted") {
    const next = check.configuration.externalProviders;
    // The host's own object only by reference: two instances of one wallet
    // class can be equal by value, and comparing values runs its getters.
    return next?.provider === last.provider &&
      Equal.equals(
        Struct.omit(next, ["provider"]),
        Struct.omit(last, ["provider"])
      )
      ? undefined
      : check;
  }
  const externalProviders = afterInvalidWallet(host.externalProviders, wallet);
  if (externalProviders === host.externalProviders) return undefined;
  return {
    _tag: "Accepted",
    configuration: {
      ...applied,
      externalProviders: { ...last, currentAddress: "" },
    },
    initParams,
    host: { ...host, externalProviders },
    warnings: [],
    errors: [],
  };
};

/**
 * One element's requested fields: they survive disconnection, and an update
 * the check rejects. The Widget Instance keeps what it last accepted, but for
 * the host wallet, and the next write is checked with everything the host
 * asked for. A write that can never apply is discarded as it arrives and
 * reported with the next flush. Each Widget Instance gets its own connection
 * context, accepted inputs and warning history.
 */
export class HostConfigurationStore {
  #requested: HostInput = {};
  /** The request as the last flush left it. */
  #checked: HostInput | undefined;
  /** Why the batch's objects and patches that are invalid as writes are. */
  #invalidWrites: ReadonlyArray<ConfigurationIssue> = [];
  #connect: ConnectContext | undefined;
  #mounted: AppliedConfiguration | undefined;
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
    this.#requested = { ...this.#requested, [field]: value };
  }

  /**
   * An object or patch that is invalid as a write leaves nothing behind, but
   * for a patch's host wallet.
   */
  writeFields(source: "config" | "update", value: HostInput): void {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      this.#discard([
        { path: source, message: "expected a configuration object" },
      ]);
      return;
    }
    const fields = hostConfigurationFields.filter((field) =>
      Object.hasOwn(value, field)
    );
    const written: HostInput = Struct.pick(value, fields);
    if (source === "config") {
      this.#requested = written;
      // This object takes the place of one that was not an object.
      this.#invalidWrites = this.#invalidWrites.filter(
        ({ path }) => path !== "config"
      );
      return;
    }
    const fixed = fields.find((field) => fixedFields.has(field));
    const issues =
      fixed === undefined
        ? ownIssuesOf(written)
        : [{ path: fixed, message: "not a live field; use config instead" }];
    if (issues.length > 0) {
      this.#discard(issues);
      this.#keepPatchWallet(written.externalProviders);
      return;
    }
    this.#requested = { ...this.#requested, ...written };
  }

  /** A discarded patch's host wallet still replaces the one before it. */
  #keepPatchWallet(wallet: unknown): void {
    if (wallet === undefined) return;
    const issues = ownIssuesOf({ externalProviders: wallet });
    if (issues.length === 0) {
      this.write("externalProviders", wallet);
      return;
    }
    this.#discard(issues);
    const last = this.#requested.externalProviders;
    if (Predicate.isObject(last)) {
      this.write("externalProviders", afterInvalidWallet(last, wallet));
    }
  }

  #discard(issues: ReadonlyArray<ConfigurationIssue>): void {
    this.#invalidWrites = [...this.#invalidWrites, ...issues];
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
    const discarded = this.#invalidWrites;
    this.#invalidWrites = [];
    const check = checkHostConfiguration(
      this.#requested,
      this.#mounted,
      connect
    );
    if (check._tag === "Rejected") {
      this.#keepHostWalletPresence();
      this.#checked = this.#requested;
      const issues = [...discarded, ...check.issues];
      const wallet =
        this.#mounted &&
        checkWalletAlone(
          this.#requested.externalProviders,
          this.#mounted,
          connect
        );
      return wallet === undefined
        ? {
            _tag: "Rejected",
            initial: this.#mounted === undefined,
            issues: dedupe(issues),
          }
        : this.#accept(wallet, issues);
    }

    // Ignored fields still read back as requested. Provider presence is the
    // exception: restore the latest accepted wallet, not the initial one.
    if (check.errors.length > 0) {
      const { externalProviders } = check.host;
      this.#requested = { ...this.#requested, externalProviders };
    }
    this.#checked = this.#requested;
    return this.#accept(check, discarded);
  }

  /** Applies `check`, reporting `issues` before its own errors. */
  #accept(
    check: AcceptedConfiguration,
    issues: ReadonlyArray<ConfigurationIssue>
  ): HostConfigurationFlush {
    const { host, configuration, initParams, errors, warnings } = check;
    this.#mounted = {
      host,
      configuration: this.#mounted?.configuration ?? configuration,
      applied: configuration,
      initParams,
    };
    // Reported once while it lasts: no later write is at fault.
    const reportedNoSupportedChain = this.#noSupportedChain;
    this.#noSupportedChain = errors.some(isNoSupportedChainError);
    return {
      _tag: "Accepted",
      configuration,
      initParams,
      errors: dedupe([
        ...issues,
        ...(reportedNoSupportedChain
          ? errors.filter((error) => !isNoSupportedChainError(error))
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

  /**
   * Ends the Widget Instance. The next one starts from the request or, when
   * the request cannot mount, from what this one last accepted.
   */
  reset(): void {
    if (
      this.#mounted !== undefined &&
      Result.isFailure(decodeHostConfiguration(this.#requested))
    ) {
      // Written just before the element left: the next flush reports it.
      if (this.#requested !== this.#checked) {
        const left = this.flush();
        this.#discard(left._tag === "Rejected" ? left.issues : left.errors);
      }
      this.#requested = this.#mounted.host;
    }
    this.#connect = undefined;
    this.#mounted = undefined;
    this.#reported.clear();
    this.#noSupportedChain = false;
  }
}
