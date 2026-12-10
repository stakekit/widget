/**
 * How the panel edits each Host Configuration field. The table covers every
 * field of `YieldWidgetConfiguration` the link carries (a missing one fails
 * the type check); the connection fields live in this browser's storage and
 * `externalProviders` follows the wallet mode.
 *
 * The panel writes what it is given without checking it, so bad input
 * reaches the element and shows up as `yield-config-*` events in the log.
 */
import type {
  SKNetwork,
  SKToken,
  YieldWidgetConfiguration,
} from "../src/public-api/types.ts";
import type { ConnectionField } from "./connection-settings.ts";

/** A function form of a field, chosen by name: functions don't fit a link. */
const functionSamples = {
  mapWalletFn: {
    /** Prefixes every wallet name, to see the list mapping apply. */
    prefixNames: (wallet: {
      readonly iconUrl: string | (() => Promise<string>);
      readonly name: string;
      readonly iconBackground: string;
    }) => ({ ...wallet, name: `Host: ${wallet.name}` }),
  },
  tokenIconMapping: {
    /** One placeholder icon for every token. */
    placeholder: (token: SKToken) =>
      `https://placehold.co/64x64?text=${encodeURIComponent(token.symbol)}`,
  },
  chainIconMapping: {
    /** One placeholder icon for every network. */
    placeholder: (network: SKNetwork) =>
      `https://placehold.co/64x64?text=${encodeURIComponent(network)}`,
  },
} as const;

type SampleField = keyof typeof functionSamples;

export type FieldEditor =
  /** A select of the field's values. */
  | Readonly<{ kind: "choice"; options: ReadonlyArray<string> }>
  /** A select of unset, `true` and `false`. */
  | Readonly<{ kind: "flag" }>
  /** Text, committed when the field loses focus. */
  | Readonly<{ kind: "text" }>
  /** A number, committed as typed: text that is no number is sent as text. */
  | Readonly<{ kind: "number" }>
  /** JSON, committed when the field loses focus; samples name function forms. */
  | Readonly<{ kind: "json"; samples: ReadonlyArray<string> }>;

export type EditedField = Exclude<
  keyof YieldWidgetConfiguration,
  ConnectionField | "externalProviders"
>;

const flag: FieldEditor = { kind: "flag" };
const json: FieldEditor = { kind: "json", samples: [] };
const samples = (field: SampleField): FieldEditor => ({
  kind: "json",
  samples: Object.keys(functionSamples[field]),
});

export const fieldEditors: Readonly<Record<EditedField, FieldEditor>> = {
  appearance: json,
  borrowEnabled: flag,
  borrowMarketsScope: { kind: "choice", options: ["all", "enabled"] },
  chainIconMapping: samples("chainIconMapping"),
  customTranslations: json,
  disableAutoScrollToTop: flag,
  disableInitLayoutAnimation: flag,
  disableInjectedProviderDiscovery: flag,
  disableResizingInputFontSize: flag,
  hideAccountAndChainSelector: flag,
  hideChainSelector: flag,
  hideGasFee: flag,
  hideNetworkLogo: flag,
  initialChain: { kind: "number" },
  institutionalWallets: flag,
  isSafe: flag,
  language: { kind: "choice", options: ["en", "fr"] },
  layout: { kind: "choice", options: ["compact", "dashboard"] },
  mapWalletFn: samples("mapWalletFn"),
  preferredTokenYieldsPerNetwork: json,
  tokenIconMapping: samples("tokenIconMapping"),
  tonConnectManifestUrl: { kind: "text" },
  validatorsConfig: json,
  variant: {
    kind: "choice",
    options: ["default", "zerion", "utila", "finery", "porto"],
  },
  walletPolicy: json,
  yieldCategoryOrder: json,
  yieldGrouping: { kind: "choice", options: ["flat", "category"] },
  yieldProviderOrder: json,
};

export const editedFields = Object.keys(
  fieldEditors
).sort() as ReadonlyArray<EditedField>;

const sampleKey = "$sample";

/** The link's form of a function sample. */
export const sampleValue = (name: string) => ({ [sampleKey]: name });

const isSampleField = (field: string): field is SampleField =>
  field in functionSamples;

/**
 * A link value as the element takes it: a `{ "$sample": name }` of a field
 * with function samples becomes that function; anything else is as given.
 */
export const hostValue = (field: string, value: unknown): unknown => {
  if (
    !isSampleField(field) ||
    typeof value !== "object" ||
    value === null ||
    !(sampleKey in value)
  ) {
    return value;
  }
  const name: unknown = Reflect.get(value, sampleKey);
  const fieldSamples: Readonly<Record<string, unknown>> =
    functionSamples[field];
  return typeof name === "string" && name in fieldSamples
    ? fieldSamples[name]
    : value;
};
