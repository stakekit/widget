import {
  Data,
  Option,
  Predicate,
  Result,
  Schema,
  SchemaGetter,
  SchemaIssue,
  Struct,
} from "effect";

import type { SKAppearance } from "../../domain/configuration/contract.ts";
import { YieldCategory } from "../../domain/earn/contract.ts";
import type { YieldProviderOrder } from "../../domain/earn/yield-provider-order.ts";
import type { PreferredTokenYieldsPerNetwork } from "../../domain/earn/yield.ts";
import { ProviderId, YieldId } from "../../domain/identity/identifiers.ts";
import { Network } from "../../domain/network/network.ts";
import { HostTokenKey } from "../../domain/token/token.ts";
import {
  EvmChainIds,
  MiscChainIds,
  SubstrateChainIds,
  type SupportedSKChainIds,
} from "../../domain/wallet/chain-ids.ts";
import { isHostWalletChainId } from "../../domain/wallet/host-wallet-network.ts";
import type {
  SKBorrowWallet,
  SKWallet,
} from "../../domain/wallet/host-wallet.ts";
import {
  type AppearanceDecodeWarning,
  decodeAppearance,
} from "./appearance-decoder.ts";
import { exhaustiveLiterals } from "./exhaustive-literals.ts";
import type { ExternalProviderSnapshot } from "./external-provider-snapshot.ts";
import { variantHostProfiles } from "./host-profile.ts";
import type {
  WidgetConfig as LegacyWidgetConfig,
  WidgetAppearance,
  WidgetLayout,
} from "./widget-config-model.ts";

/**
 * The Host Configuration decode (spec §2), copied from the old package's
 * `widget-config-boundary.ts` and reshaped for `<yield-widget>`: no `theme`,
 * `dashboardVariant`, `chainModal` (the `chain-picker` slot replaces it and
 * is optional), `tracking`, `onMountAnimationComplete` or `portalContainer`,
 * and no renamed translation keys.
 */

// Hosts may set any optional field to `undefined`; decoding normalizes it to
// an absent key so consumers see a single "not set" representation.
const optional = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(Schema.UndefinedOr(schema)).pipe(
    Schema.decodeTo(Schema.optionalKey(Schema.toType(schema)), {
      decode: SchemaGetter.transformOptional(
        Option.filter(Predicate.isNotUndefined)
      ),
      encode: SchemaGetter.passthroughSubtype(),
    })
  );

const supportedChainIds = exhaustiveLiterals<SupportedSKChainIds>()([
  EvmChainIds.Ethereum,
  EvmChainIds.Polygon,
  EvmChainIds.Optimism,
  EvmChainIds.Arbitrum,
  EvmChainIds.AvalancheC,
  EvmChainIds.Celo,
  EvmChainIds.Harmony,
  EvmChainIds.Viction,
  EvmChainIds.Binance,
  EvmChainIds.Base,
  EvmChainIds.Linea,
  EvmChainIds.Core,
  EvmChainIds.Sonic,
  EvmChainIds.EthereumHoodi,
  EvmChainIds.EthereumGoerli,
  EvmChainIds.EthereumSepolia,
  EvmChainIds.Unichain,
  EvmChainIds.Katana,
  EvmChainIds.Gnosis,
  EvmChainIds.Hyperevm,
  EvmChainIds.Plasma,
  EvmChainIds.Monad,
  EvmChainIds.MonadTestnet,
  EvmChainIds.Robinhood,
  EvmChainIds.RobinhoodTestnet,
  EvmChainIds.Pharos,
  SubstrateChainIds.Polkadot,
  SubstrateChainIds.Bittensor,
  MiscChainIds.Near,
  MiscChainIds.Tezos,
  MiscChainIds.Solana,
  MiscChainIds.Tron,
  MiscChainIds.Ton,
  MiscChainIds.Cardano,
]);

const SupportedChainId = Schema.Literals(supportedChainIds);

type HostLanguage = NonNullable<LegacyWidgetConfig["language"]>;
type HostVariant = LegacyWidgetConfig["variant"];

const yieldCategoryValues = exhaustiveLiterals<YieldCategory>()([
  YieldCategory.RWA,
  YieldCategory.DeFi,
  YieldCategory.Stake,
]);
const hostLanguageValues = exhaustiveLiterals<HostLanguage>()(["en", "fr"]);
const hostVariantValues = exhaustiveLiterals<HostVariant>()([
  "default",
  "finery",
  "porto",
  "utila",
  "zerion",
]);
const hostLayoutValues = ["compact", "dashboard"] as const;
const hostYieldGroupingValues = exhaustiveLiterals<
  LegacyWidgetConfig["yieldGrouping"]
>()(["flat", "category"]);
const borrowMarketsScopeValues = exhaustiveLiterals<
  LegacyWidgetConfig["borrowMarketsScope"]
>()(["all", "enabled"]);

interface TranslationTree {
  readonly [key: string]: string | TranslationTree;
}

const TranslationTree: Schema.Codec<TranslationTree> = Schema.Record(
  Schema.String,
  Schema.Union([
    Schema.String,
    Schema.suspend((): Schema.Codec<TranslationTree> => TranslationTree),
  ])
);

const CustomTranslations = Schema.Struct({
  en: optional(Schema.Struct({ translation: TranslationTree })),
  fr: optional(Schema.Struct({ translation: TranslationTree })),
} satisfies Record<HostLanguage, Schema.Constraint>);

const preferredOrders = ["rewardRate", "listed"] as const;

const validatorPolicyFields = {
  allowed: optional(Schema.Array(Schema.String)),
  blocked: optional(Schema.Array(Schema.String)),
  mergePreferredWithDefault: optional(Schema.Boolean),
  preferred: optional(Schema.Array(Schema.String)),
  preferredOnly: optional(Schema.Boolean),
  preferredOrder: optional(Schema.Literals(preferredOrders)),
};

const ValidatorPolicy = Schema.Struct(validatorPolicyFields);
// The policy with any `preferredOrder`, to keep the rest when only it fails.
const ValidatorPolicyAnyOrder = Schema.Struct({
  ...validatorPolicyFields,
  preferredOrder: optional(Schema.Unknown),
});

const IconMapping = Schema.Record(Schema.String, Schema.String);
// Fields recovered entry by entry: only their outer shape is decoded with the
// Host Configuration, so an invalid entry drops only itself.
const LooseRecord = Schema.Record(Schema.String, Schema.Unknown);
const PreferredYield = Schema.Union([Schema.Literal("*"), YieldId]);

const ExternalProviderValues = Schema.Struct({
  currentAddress: Schema.String,
  currentChain: optional(Schema.Int),
  initToken: optional(
    Schema.TemplateLiteral([Schema.String, Schema.Literal("-"), Schema.String])
  ),
  supportedChainIds: optional(Schema.Array(Schema.Int)),
  type: Schema.Literal("generic"),
});

/** The account and chain a host wallet names, whatever else of it is invalid. */
export const decodeWalletAccount = Schema.decodeUnknownOption(
  ExternalProviderValues.mapFields(
    Struct.pick(["currentAddress", "currentChain"])
  )
);

const WalletPolicy = Schema.Struct({
  allow: optional(Schema.Array(Schema.String)),
  deny: optional(Schema.Array(Schema.String)),
  groupOrder: optional(Schema.Array(Schema.String)),
  groups: optional(Schema.Record(Schema.String, Schema.String)),
  order: optional(Schema.Array(Schema.String)),
});

/** The Host Configuration's data fields; `mapWalletFn` and mappers are opaque. */
const HostConfigurationValues = Schema.Struct({
  appearance: optional(Schema.Unknown),
  apiKey: Schema.NonEmptyString,
  baseUrl: optional(Schema.String),
  borrowApiUrl: optional(Schema.String),
  borrowEnabled: optional(Schema.Boolean),
  borrowMarketsScope: optional(Schema.Literals(borrowMarketsScopeValues)),
  chainIconMapping: optional(LooseRecord),
  customTranslations: optional(CustomTranslations),
  yieldCategoryOrder: optional(
    Schema.Array(Schema.Literals(yieldCategoryValues))
  ),
  disableAutoScrollToTop: optional(Schema.Boolean),
  disableInitLayoutAnimation: optional(Schema.Boolean),
  disableInjectedProviderDiscovery: optional(Schema.Boolean),
  disableResizingInputFontSize: optional(Schema.Boolean),
  externalProviders: optional(ExternalProviderValues),
  hideAccountAndChainSelector: optional(Schema.Boolean),
  hideChainSelector: optional(Schema.Boolean),
  hideGasFee: optional(Schema.Boolean),
  hideNetworkLogo: optional(Schema.Boolean),
  layout: optional(Schema.Literals(hostLayoutValues)),
  initialChain: optional(SupportedChainId),
  institutionalWallets: optional(Schema.Boolean),
  isSafe: optional(Schema.Boolean),
  language: optional(Schema.Literals(hostLanguageValues)),
  preferredTokenYieldsPerNetwork: optional(LooseRecord),
  tokenIconMapping: optional(IconMapping),
  tonConnectManifestUrl: optional(Schema.String),
  validatorsConfig: optional(LooseRecord),
  variant: optional(Schema.Literals(hostVariantValues)),
  walletPolicy: optional(WalletPolicy),
  yieldGrouping: optional(Schema.Literals(hostYieldGroupingValues)),
  yieldProviderOrder: optional(LooseRecord),
  yieldsApiUrl: optional(Schema.String),
});

type HostConfigurationValueData = typeof HostConfigurationValues.Type;

type ChainIconMapper = Extract<
  NonNullable<LegacyWidgetConfig["chainIconMapping"]>,
  (...args: never[]) => unknown
>;
type TokenIconMapper = Extract<
  NonNullable<LegacyWidgetConfig["tokenIconMapping"]>,
  (...args: never[]) => unknown
>;
/** Host Configuration fields keyed by network. */
type NetworkKeyedField =
  | "chainIconMapping"
  | "preferredTokenYieldsPerNetwork"
  | "validatorsConfig";

export type DecodedHostConfiguration = Omit<
  HostConfigurationValueData,
  | "appearance"
  | "externalProviders"
  | "tokenIconMapping"
  | NetworkKeyedField
  | "yieldProviderOrder"
> &
  Readonly<{
    appearance: WidgetAppearance;
    chainIconMapping: LegacyWidgetConfig["chainIconMapping"];
    externalProviders: ExternalProviderSnapshot | undefined;
    mapWalletFn: LegacyWidgetConfig["mapWalletFn"];
    preferredTokenYieldsPerNetwork: PreferredTokenYieldsPerNetwork | undefined;
    tokenIconMapping: LegacyWidgetConfig["tokenIconMapping"];
    validatorsConfig:
      | Partial<Record<Network | "*", typeof ValidatorPolicy.Type>>
      | undefined;
    yieldProviderOrder: YieldProviderOrder | undefined;
  }>;

export type InvalidHostConfigurationIssue =
  | "borrow-provider-capability-missing"
  | "borrow-requires-category-grouping"
  | "borrow-requires-dashboard"
  | "host-configuration-decode-failed"
  | "institutional-wallets-with-external-provider";

export class InvalidHostConfiguration extends Data.TaggedError(
  "InvalidHostConfiguration"
)<{
  readonly cause?: Schema.SchemaError;
  readonly issuePaths: ReadonlyArray<string>;
  readonly issues: ReadonlyArray<InvalidHostConfigurationIssue>;
}> {}

export type HostConfigurationWarning =
  /** An `appearance` value that does not decode; only that value is dropped. */
  | Readonly<{
      readonly _tag: "Appearance";
      readonly issue: AppearanceDecodeWarning["issue"];
      readonly path: string;
    }>
  /** An entry under a key that names no network; only that entry is dropped. */
  | Readonly<{
      readonly _tag: "UnknownNetworkKey";
      readonly field: NetworkKeyedField;
      readonly key: string;
    }>
  /** A value that does not decode; only its entry is dropped. */
  | Readonly<{
      readonly _tag: "InvalidEntry";
      readonly field: NetworkKeyedField | "yieldProviderOrder";
      readonly path: string;
    }>
  /** A chain the host wallet supports and the widget does not; only it is dropped. */
  | Readonly<{ readonly _tag: "UnsupportedChain"; readonly chainId: number }>;

export type HostConfigurationDecodeSuccess = Readonly<{
  configuration: DecodedHostConfiguration;
  warnings: ReadonlyArray<HostConfigurationWarning>;
}>;

const issuePaths = (error: Schema.SchemaError): ReadonlyArray<string> => [
  ...new Set(
    SchemaIssue.makeFormatterStandardSchemaV1()(error.issue).issues.map(
      (issue) => issue.path?.map(String).join(".") ?? ""
    )
  ),
];

const isNetwork = Schema.is(Network);

const isNetworkOrAnyKey = (key: string): key is Network | "*" =>
  key === "*" || isNetwork(key);

type NetworkKeyedEntries<Key extends string, Value> = Readonly<{
  entries: Partial<Record<Key, Value>> | undefined;
  warnings: ReadonlyArray<HostConfigurationWarning>;
}>;

/**
 * Keeps the entries under a network key whose value decodes. An unknown key
 * is dropped before its value is read; each dropped entry is a warning.
 * `decodeValue` may add warnings for entries nested in a value it keeps.
 */
const keepNetworkEntries = <Key extends string, Value>(
  field: NetworkKeyedField,
  record: Readonly<Record<string, unknown>> | undefined,
  isKey: (key: string) => key is Key,
  decodeValue: (
    value: unknown,
    key: Key,
    warnings: Array<HostConfigurationWarning>
  ) => Option.Option<Value>
): NetworkKeyedEntries<Key, Value> => {
  if (record === undefined) return { entries: undefined, warnings: [] };
  const entries: Partial<Record<Key, Value>> = {};
  const warnings: Array<HostConfigurationWarning> = [];
  for (const [key, raw] of Object.entries(record)) {
    if (!isKey(key)) {
      warnings.push({ _tag: "UnknownNetworkKey", field, key });
      continue;
    }
    const value = decodeValue(raw, key, warnings);
    if (Option.isSome(value)) entries[key] = value.value;
    else warnings.push({ _tag: "InvalidEntry", field, path: key });
  }
  return { entries, warnings };
};

const decodeIconUrl = Schema.decodeUnknownOption(Schema.String);
const decodeValidatorPolicy = Schema.decodeUnknownOption(ValidatorPolicy);
const decodeValidatorPolicyAnyOrder = Schema.decodeUnknownOption(
  ValidatorPolicyAnyOrder
);
const decodeHostTokenKey = Schema.decodeUnknownOption(HostTokenKey);
const decodePreferredYield = Schema.decodeUnknownOption(PreferredYield);
const decodeProviderId = Schema.decodeUnknownOption(ProviderId);

/**
 * One network's Validator Policy. An unknown `preferredOrder` drops only
 * itself: dropping the whole policy would lift its allowlist and blocklist.
 */
const decodeValidatorPolicyEntry = (
  policy: unknown,
  network: Network | "*",
  warnings: Array<HostConfigurationWarning>
) => {
  const decoded = decodeValidatorPolicy(policy);
  if (Option.isSome(decoded)) return decoded;
  const recovered = decodeValidatorPolicyAnyOrder(policy);
  if (Option.isNone(recovered)) return Option.none();
  warnings.push({
    _tag: "InvalidEntry",
    field: "validatorsConfig",
    path: `${network}.preferredOrder`,
  });
  const { preferredOrder: _, ...rest } = recovered.value;
  return Option.some(rest);
};

/** One network's preferred token yields that decode; each other is a warning. */
const decodePreferredYields = (
  tokens: unknown,
  network: Network,
  warnings: Array<HostConfigurationWarning>
): Option.Option<Partial<Record<HostTokenKey, YieldId | "*">>> => {
  if (!Predicate.isObject(tokens)) return Option.none();
  const kept: Partial<Record<HostTokenKey, YieldId | "*">> = {};
  for (const [token, yieldId] of Object.entries(tokens)) {
    const key = decodeHostTokenKey(token);
    const value = decodePreferredYield(yieldId);
    if (Option.isSome(key) && Option.isSome(value)) {
      kept[key.value] = value.value;
    } else {
      warnings.push({
        _tag: "InvalidEntry",
        field: "preferredTokenYieldsPerNetwork",
        path: `${network}.${token}`,
      });
    }
  }
  return Option.some(kept);
};

/** Keeps each category's provider IDs that decode; each other is a warning. */
const keepProviderIds = (
  order: HostConfigurationValueData["yieldProviderOrder"]
) => {
  if (order === undefined) return { order: undefined, warnings: [] };
  const warnings: Array<HostConfigurationWarning> = [];
  const kept: Partial<Record<YieldCategory, ReadonlyArray<ProviderId>>> = {};
  for (const category of yieldCategoryValues) {
    const providerIds = order[category];
    if (providerIds === undefined) continue;
    if (!Array.isArray(providerIds)) {
      warnings.push({
        _tag: "InvalidEntry",
        field: "yieldProviderOrder",
        path: category,
      });
      continue;
    }
    kept[category] = providerIds.flatMap((providerId: unknown, index) => {
      const decoded = decodeProviderId(providerId);
      if (Option.isSome(decoded)) return [decoded.value];
      warnings.push({
        _tag: "InvalidEntry",
        field: "yieldProviderOrder",
        path: `${category}.${index}`,
      });
      return [];
    });
  }
  return { order: kept, warnings };
};

/**
 * Keeps the host wallet's chains it can be handed transactions for; each
 * other is a warning.
 */
const keepSupportedChains = (
  externalProviders: HostConfigurationValueData["externalProviders"]
) => {
  if (externalProviders?.supportedChainIds === undefined) {
    return { externalProviders, warnings: [] };
  }
  const chainIds = externalProviders.supportedChainIds;
  return {
    externalProviders: {
      ...externalProviders,
      supportedChainIds: chainIds.filter(isHostWalletChainId),
    },
    warnings: chainIds
      .filter((chainId) => !isHostWalletChainId(chainId))
      .map((chainId): HostConfigurationWarning => ({
        _tag: "UnsupportedChain",
        chainId,
      })),
  };
};

/** The host's `appearance` over the light scheme with no values. */
const resolveWidgetAppearance = (
  host: SKAppearance | undefined
): WidgetAppearance => ({
  colorScheme: host?.colorScheme ?? "light",
  colors: {
    light: { ...host?.colors?.light },
    dark: { ...host?.colors?.dark },
  },
  radius: { ...host?.radius },
  controlHeight: { ...host?.controlHeight },
  font: { ...host?.font },
  fontWeight: { ...host?.fontWeight },
});

/** The Widget's Appearance; an invalid value is dropped with a warning. */
const decodeWidgetAppearance = (input: unknown) => {
  const decoded =
    input === undefined
      ? { appearance: undefined, warnings: [] }
      : decodeAppearance(input);
  return {
    appearance: resolveWidgetAppearance(decoded.appearance),
    warnings: decoded.warnings.map((warning): HostConfigurationWarning => ({
      _tag: "Appearance",
      ...warning,
    })),
  };
};

/** A field a host may set to a function, which the data decode skips. */
const functionOf = <F>(value: unknown): F | undefined =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a host's function is opaque; its contract is the field's public type.
  typeof value === "function" ? (value as F) : undefined;

/** The host's values with function-valued mappers left out. */
const projectValues = (host: Readonly<Record<string, unknown>>) => ({
  ...host,
  chainIconMapping:
    typeof host.chainIconMapping === "function"
      ? undefined
      : host.chainIconMapping,
  tokenIconMapping:
    typeof host.tokenIconMapping === "function"
      ? undefined
      : host.tokenIconMapping,
});

const providerPath = "externalProviders.provider";
const walletMethods = [
  "getTransactionStatus",
  "sendTransaction",
  "signMessage",
  "signZamaPermit",
  "switchChain",
] as const;
const borrowMethods = ["sendBorrowTransaction", "signTypedData"] as const;
/** Callbacks a wallet may leave out; set, they must be functions. */
const optionalMethods: Partial<Record<keyof SKBorrowWallet, true>> = {
  getTransactionStatus: true,
  signZamaPermit: true,
};

/** Inspect methods on the original receiver, including prototype methods. */
const hasMethods = <Key extends keyof SKBorrowWallet>(
  provider: object,
  keys: ReadonlyArray<Key>,
  missing: string[]
): provider is Pick<SKBorrowWallet, Key> => {
  const before = missing.length;
  for (const key of keys) {
    const method: unknown = Reflect.get(provider, key);
    if (method === undefined && optionalMethods[key]) continue;
    if (typeof method !== "function") missing.push(`${providerPath}.${key}`);
  }
  return missing.length === before;
};

type WalletCapability =
  | { borrow: false; provider: SKWallet }
  | { borrow: true; provider: SKBorrowWallet };

/** Function capabilities are opaque to the data decode. Collect all missing
 * methods in one pass without copying a class instance or losing its `this`. */
const walletCapability = (
  input: unknown,
  borrow: boolean
): Result.Result<WalletCapability, InvalidHostConfiguration> => {
  const provider = Predicate.hasProperty(input, "provider")
    ? input.provider
    : undefined;
  if (
    typeof provider !== "object" ||
    provider === null ||
    Array.isArray(provider)
  ) {
    return Result.fail(
      new InvalidHostConfiguration({
        issuePaths: [providerPath],
        issues: ["host-configuration-decode-failed"],
      })
    );
  }
  const missing: string[] = [];
  const staking = hasMethods(provider, walletMethods, missing);
  const borrowing = borrow && hasMethods(provider, borrowMethods, missing);
  if (staking && borrowing) return Result.succeed({ borrow: true, provider });
  if (staking && !borrow) return Result.succeed({ borrow: false, provider });
  return Result.fail(
    new InvalidHostConfiguration({
      issuePaths: missing,
      issues: [
        staking
          ? "borrow-provider-capability-missing"
          : "host-configuration-decode-failed",
      ],
    })
  );
};

/** The Layout a decoded Host Configuration selects. */
export const hostLayout = (configuration: {
  readonly layout?: string | undefined;
}): WidgetLayout =>
  configuration.layout === "dashboard" ? "Dashboard" : "Compact";

/** The cross-field issues; a Borrow wallet's missing callbacks name their own paths. */
type SemanticHostConfigurationIssue = Exclude<
  InvalidHostConfigurationIssue,
  "borrow-provider-capability-missing" | "host-configuration-decode-failed"
>;

const semanticIssues = (
  configuration: DecodedHostConfiguration
): ReadonlyArray<SemanticHostConfigurationIssue> => {
  const issues: Array<SemanticHostConfigurationIssue> = [];

  if (
    configuration.borrowEnabled === true &&
    hostLayout(configuration) !== "Dashboard"
  ) {
    issues.push("borrow-requires-dashboard");
  }
  if (
    configuration.borrowEnabled === true &&
    configuration.yieldGrouping === "flat"
  ) {
    issues.push("borrow-requires-category-grouping");
  }
  // Institutional wallets replace the widget's wallet list, while an external
  // provider means the host owns the wallet and no list is shown.
  if (
    configuration.externalProviders !== undefined &&
    (configuration.institutionalWallets === true ||
      variantHostProfiles[configuration.variant ?? "default"]
        .forcesInstitutionalWallets)
  ) {
    issues.push("institutional-wallets-with-external-provider");
  }

  return issues;
};

const semanticIssuePath: Record<SemanticHostConfigurationIssue, string> = {
  "borrow-requires-category-grouping": "yieldGrouping",
  "borrow-requires-dashboard": "layout",
  "institutional-wallets-with-external-provider": "externalProviders",
};

/**
 * Decodes a whole Host Configuration at once: data fields through Schemas,
 * function fields by reference, then the cross-field rules. Values that
 * cannot apply are dropped with a warning; anything else invalid rejects the
 * whole configuration.
 */
export const decodeHostConfiguration = (
  host: Readonly<Record<string, unknown>>
): Result.Result<HostConfigurationDecodeSuccess, InvalidHostConfiguration> => {
  const decoded = Schema.decodeUnknownResult(HostConfigurationValues)(
    projectValues(host),
    { errors: "all" }
  );
  const wallet = Predicate.isObject(host.externalProviders)
    ? walletCapability(host.externalProviders, host.borrowEnabled === true)
    : undefined;
  if (Result.isFailure(decoded)) {
    const paths = issuePaths(decoded.failure);
    return Result.fail(
      new InvalidHostConfiguration({
        cause: decoded.failure,
        issuePaths:
          wallet && Result.isFailure(wallet)
            ? [...paths, ...wallet.failure.issuePaths]
            : paths,
        issues: ["host-configuration-decode-failed"],
      })
    );
  }
  if (wallet && Result.isFailure(wallet)) return Result.fail(wallet.failure);
  const values = decoded.success;

  const appearance = decodeWidgetAppearance(values.appearance);
  const chainIcons = keepNetworkEntries(
    "chainIconMapping",
    values.chainIconMapping,
    isNetwork,
    (value) => decodeIconUrl(value)
  );
  const preferredTokenYields = keepNetworkEntries(
    "preferredTokenYieldsPerNetwork",
    values.preferredTokenYieldsPerNetwork,
    isNetwork,
    decodePreferredYields
  );
  const hostWallet = keepSupportedChains(values.externalProviders);
  const providerOrder = keepProviderIds(values.yieldProviderOrder);
  const validators = keepNetworkEntries(
    "validatorsConfig",
    values.validatorsConfig,
    isNetworkOrAnyKey,
    decodeValidatorPolicyEntry
  );

  const configuration: DecodedHostConfiguration = {
    ...values,
    appearance: appearance.appearance,
    chainIconMapping:
      functionOf<ChainIconMapper>(host.chainIconMapping) ?? chainIcons.entries,
    externalProviders:
      hostWallet.externalProviders && wallet
        ? { ...hostWallet.externalProviders, ...wallet.success }
        : undefined,
    mapWalletFn: functionOf(host.mapWalletFn),
    preferredTokenYieldsPerNetwork: preferredTokenYields.entries,
    tokenIconMapping:
      functionOf<TokenIconMapper>(host.tokenIconMapping) ??
      values.tokenIconMapping,
    validatorsConfig: validators.entries,
    yieldProviderOrder: providerOrder.order,
  };
  const issues = semanticIssues(configuration);
  if (issues.length > 0) {
    return Result.fail(
      new InvalidHostConfiguration({
        issuePaths: [
          ...new Set(issues.map((issue) => semanticIssuePath[issue])),
        ],
        issues,
      })
    );
  }

  return Result.succeed({
    configuration,
    warnings: [
      ...appearance.warnings,
      ...chainIcons.warnings,
      ...preferredTokenYields.warnings,
      ...validators.warnings,
      ...providerOrder.warnings,
      ...hostWallet.warnings,
    ],
  });
};
