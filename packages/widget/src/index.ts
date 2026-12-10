/**
 * The package root and its published declaration: no side effects. Every
 * value carries its public type explicitly, so `build:types` emits this file
 * alone, referencing nothing but `src/public-api`, and the annotation checks
 * the implementation against the hand-written contract.
 */
import { defineYieldWidget as defineImplementation } from "./app/element/define.ts";
import { YieldWidgetElement as ElementImplementation } from "./app/element/yield-widget-element.ts";
import type {
  DefineYieldWidget,
  YieldWidgetElement as PublicYieldWidgetElement,
  YieldWidgetElementConstructor,
  YieldWidgetEventNames,
  YieldWidgetProperty,
} from "./public-api/element.js";
import { hostConfigurationFields } from "./services/config/host-configuration.ts";

export type {
  DefineYieldWidget,
  YieldWidgetConfigurationIssue,
  YieldWidgetElementConstructor,
  YieldWidgetEventDetails,
  YieldWidgetEventMap,
  YieldWidgetEventNames,
  YieldWidgetHelpType,
  YieldWidgetProperty,
} from "./public-api/element.js";
export type {
  ActionMeta,
  BittensorTx,
  EvmTx,
  SKActionArguments,
  SKActionType,
  SKAppearance,
  SKBorrowExternalProviders,
  SKBorrowMarketsScope,
  SKBorrowSignatureResult,
  SKBorrowTx,
  SKBorrowTxMeta,
  SKBorrowTxResult,
  SKBorrowWallet,
  SKColorRole,
  SKCustomTranslations,
  SKEip712TypedData,
  SKExternalProviders,
  SKHostVariant,
  SKLanguage,
  SKLayout,
  SKNetwork,
  SKPreferredTokenYieldsPerNetwork,
  SKSignMessageResult,
  SKToken,
  SKTrackEvent,
  SKTrackPage,
  SKTransactionResult,
  SKTransactionType,
  SKTranslationTree,
  SKTx,
  SKTxMeta,
  SKWallet,
  SKWalletPolicy,
  SKYieldProviderOrder,
  SKZamaPermitMeta,
  SKZamaPermitResult,
  SolanaTx,
  SupportedSKChainIds,
  TonTx,
  TronTx,
  YieldWidgetConfiguration,
} from "./public-api/types.js";
export {
  EvmChainIds,
  MiscChainIds,
  SubstrateChainIds,
  YieldCategory,
  YieldProviderId,
} from "./public-api/types.js";

export type YieldWidgetElement = PublicYieldWidgetElement;

/** The `<yield-widget>` class; `defineYieldWidget()` defines it. */
export const YieldWidgetElement: YieldWidgetElementConstructor =
  ElementImplementation;

export const defineYieldWidget: DefineYieldWidget = defineImplementation;

/**
 * Every Host Configuration field, one `<yield-widget>` property each. The
 * framework wrappers declare their inputs from it.
 */
export const yieldWidgetProperties: ReadonlyArray<YieldWidgetProperty> =
  hostConfigurationFields;

/** Each `yield-*` event and its name in the framework wrappers. */
export const yieldWidgetEvents: YieldWidgetEventNames = {
  "yield-track": "track",
  "yield-page-view": "pageView",
  "yield-mount-animation-complete": "mountAnimationComplete",
  "yield-chain-state": "chainState",
  "yield-config-error": "configError",
  "yield-config-warning": "configWarning",
  "yield-error": "error",
};
