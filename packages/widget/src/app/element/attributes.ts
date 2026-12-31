import type { HostConfigurationField } from "../../services/config/host-configuration.ts";

type Attribute = Readonly<{
  field: HostConfigurationField;
  /** The field's value for an attribute value; `null` is a removed attribute. */
  decode: (value: string | null) => unknown;
}>;

/** A string or enum: the attribute's text; removing it unsets the field. */
const text = (value: string | null) => value ?? undefined;

/**
 * A boolean: present is `true`, `"false"` is `false`, and removing it unsets
 * the field, as for a property set to `undefined`.
 */
const flag = (value: string | null) =>
  value === null ? undefined : value !== "false";

/** A chain ID: the attribute's number, checked with the configuration. */
const chainId = (value: string | null) =>
  value === null ? undefined : Number(value);

/**
 * Kebab-case attributes for every top-level string, boolean or enum field of
 * the Host Configuration (spec §2). Objects and functions are properties only.
 */
export const attributes: Readonly<Record<string, Attribute>> = {
  "api-key": { field: "apiKey", decode: text },
  "base-url": { field: "baseUrl", decode: text },
  "borrow-api-url": { field: "borrowApiUrl", decode: text },
  "borrow-enabled": { field: "borrowEnabled", decode: flag },
  "borrow-markets-scope": { field: "borrowMarketsScope", decode: text },
  "disable-auto-scroll-to-top": {
    field: "disableAutoScrollToTop",
    decode: flag,
  },
  "disable-init-layout-animation": {
    field: "disableInitLayoutAnimation",
    decode: flag,
  },
  "disable-injected-provider-discovery": {
    field: "disableInjectedProviderDiscovery",
    decode: flag,
  },
  "disable-resizing-input-font-size": {
    field: "disableResizingInputFontSize",
    decode: flag,
  },
  "hide-account-and-chain-selector": {
    field: "hideAccountAndChainSelector",
    decode: flag,
  },
  "hide-chain-selector": { field: "hideChainSelector", decode: flag },
  "hide-gas-fee": { field: "hideGasFee", decode: flag },
  "hide-network-logo": { field: "hideNetworkLogo", decode: flag },
  "initial-chain": { field: "initialChain", decode: chainId },
  "institutional-wallets": { field: "institutionalWallets", decode: flag },
  "is-safe": { field: "isSafe", decode: flag },
  language: { field: "language", decode: text },
  layout: { field: "layout", decode: text },
  "ton-connect-manifest-url": { field: "tonConnectManifestUrl", decode: text },
  variant: { field: "variant", decode: text },
  "yield-grouping": { field: "yieldGrouping", decode: text },
  "yields-api-url": { field: "yieldsApiUrl", decode: text },
};
