/**
 * The old package's public Host Configuration and payload types, which the
 * journeys' contract (`../contract.ts`) narrows to `<yield-widget>`'s until 04
 * adds the hand-written `public-api` types.
 */
export type {
  SettingsProps,
  SKBorrowSignatureResult,
  SKBorrowTx,
  SKBorrowTxMeta,
  SKBorrowTxResult,
  SKBorrowWallet,
  SKEip712TypedData,
  SKHostVariant,
} from "../../../../../widget/src/public-api/types.ts";
