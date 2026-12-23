import {
  YieldCategory as DomainYieldCategory,
  YieldProviderId as DomainYieldProviderId,
} from "../domain/earn/contract.js";
import {
  EvmChainIds,
  MiscChainIds,
  SubstrateChainIds,
} from "../domain/wallet/contract.js";

/*
 * The host-facing types (spec §2). Those the widget's services also read live
 * in Domain contracts (`contract.ts` files) and are re-exported here.
 */

export type {
  SKAppearance,
  SKBorrowMarketsScope,
  SKColorRole,
  SKCustomTranslations,
  SKHostVariant,
  SKLanguage,
  SKLayout,
  SKPreferredTokenYieldsPerNetwork,
  SKTranslationTree,
  SKYieldProviderOrder,
  YieldWidgetConfiguration,
  YieldWidgetUpdate,
} from "../domain/configuration/contract.js";
export type { SKTrackEvent, SKTrackPage } from "../domain/tracking/contract.js";
export type {
  ActionMeta,
  BittensorTx,
  EvmTx,
  SKActionArguments,
  SKActionType,
  SKBorrowExternalProviders,
  SKBorrowSignatureResult,
  SKBorrowTx,
  SKBorrowTxMeta,
  SKBorrowTxResult,
  SKBorrowWallet,
  SKEip712TypedData,
  SKExternalProviders,
  SKNetwork,
  SKRawExternalProviders,
  SKRawTransactionResult,
  SKRawTx,
  SKRawWallet,
  SKSignMessageResult,
  SKToken,
  SKTransactionResult,
  SKTransactionStatus,
  SKTransactionType,
  SKTx,
  SKTxMeta,
  SKWallet,
  SKZamaPermitMeta,
  SKZamaPermitResult,
  SolanaTx,
  SupportedSKChainIds,
  TonTx,
  TronTx,
  WalletPolicy as SKWalletPolicy,
} from "../domain/wallet/contract.js";
export {
  DomainYieldCategory as YieldCategory,
  DomainYieldProviderId as YieldProviderId,
  EvmChainIds,
  MiscChainIds,
  SubstrateChainIds,
};
