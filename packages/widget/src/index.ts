/**
 * The package root and its published declaration: no side effects. Every
 * value carries its public type explicitly, so `build:types` emits this file
 * alone, referencing nothing but `src/public-api`, and the annotation checks
 * the implementation against the hand-written contract.
 */
import { defineYieldWidget as defineImplementation } from "./app/element/define.ts";
import type { DefineYieldWidget } from "./public-api/element.js";

export type {
  DefineYieldWidget,
  YieldWidgetConfigurationIssue,
  YieldWidgetElement,
  YieldWidgetElementConstructor,
  YieldWidgetEventMap,
  YieldWidgetHelpType,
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
  SKRawExternalProviders,
  SKRawTransactionResult,
  SKRawTx,
  SKRawWallet,
  SKSignMessageResult,
  SKToken,
  SKTrackEvent,
  SKTrackPage,
  SKTransactionResult,
  SKTransactionStatus,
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
  YieldWidgetUpdate,
} from "./public-api/types.js";
export {
  EvmChainIds,
  MiscChainIds,
  SubstrateChainIds,
  YieldCategory,
  YieldProviderId,
} from "./public-api/types.js";

/**
 * Defines `<yield-widget>` and returns its class. The root exports the
 * element's type only, re-exported as declared, so the types a host library
 * emits name it through the package root.
 */
export const defineYieldWidget: DefineYieldWidget = defineImplementation;
