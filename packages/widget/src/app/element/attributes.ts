import type { HostConfigurationField } from "../../services/config/host-configuration.ts";

/**
 * What an attribute's text gives its field, by the field's kind. `null` is a
 * removed attribute, which unsets the field as `undefined` does.
 */
export const attributeDecoders = {
  /** Present is `true`, and `"false"` is `false`. */
  boolean: (value: string | null) =>
    value === null ? undefined : value !== "false",
  /** The number, checked with the configuration. */
  chainId: (value: string | null) =>
    value === null ? undefined : Number(value),
  /** A string or enum: the text itself. */
  text: (value: string | null) => value ?? undefined,
};

type Attribute = Readonly<{
  field: HostConfigurationField;
  kind: keyof typeof attributeDecoders;
}>;

/**
 * Kebab-case attributes for every top-level string, boolean or enum field of
 * the Host Configuration (spec §2). Objects and functions are properties only.
 */
export const attributes: Readonly<Record<string, Attribute>> = {
  "api-key": { field: "apiKey", kind: "text" },
  "base-url": { field: "baseUrl", kind: "text" },
  "borrow-api-url": { field: "borrowApiUrl", kind: "text" },
  "borrow-enabled": { field: "borrowEnabled", kind: "boolean" },
  "borrow-markets-scope": { field: "borrowMarketsScope", kind: "text" },
  "disable-auto-scroll-to-top": {
    field: "disableAutoScrollToTop",
    kind: "boolean",
  },
  "disable-init-layout-animation": {
    field: "disableInitLayoutAnimation",
    kind: "boolean",
  },
  "disable-injected-provider-discovery": {
    field: "disableInjectedProviderDiscovery",
    kind: "boolean",
  },
  "disable-resizing-input-font-size": {
    field: "disableResizingInputFontSize",
    kind: "boolean",
  },
  "hide-account-and-chain-selector": {
    field: "hideAccountAndChainSelector",
    kind: "boolean",
  },
  "hide-chain-selector": { field: "hideChainSelector", kind: "boolean" },
  "hide-gas-fee": { field: "hideGasFee", kind: "boolean" },
  "hide-network-logo": { field: "hideNetworkLogo", kind: "boolean" },
  "initial-chain": { field: "initialChain", kind: "chainId" },
  "institutional-wallets": { field: "institutionalWallets", kind: "boolean" },
  "is-safe": { field: "isSafe", kind: "boolean" },
  language: { field: "language", kind: "text" },
  layout: { field: "layout", kind: "text" },
  "ton-connect-manifest-url": { field: "tonConnectManifestUrl", kind: "text" },
  variant: { field: "variant", kind: "text" },
  "yield-grouping": { field: "yieldGrouping", kind: "text" },
  "yields-api-url": { field: "yieldsApiUrl", kind: "text" },
};
