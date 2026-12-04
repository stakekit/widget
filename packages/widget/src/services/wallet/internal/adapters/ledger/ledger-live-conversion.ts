import type { RawTransaction } from "@ledgerhq/wallet-api-core";
import type { Result } from "effect";

import type { Network } from "../../../../../domain/network/network";

/**
 * One Yield transaction's unsigned payload exactly as the Yield API returned
 * it, and the network it runs on. A Ledger Live Transaction is derived from
 * these alone, never from action arguments (ADR 0016).
 */
type LedgerLiveConversionInput = {
  readonly network: Network;
  readonly unsignedTransaction: string;
};

/**
 * Derives the Ledger Live Transaction for one payload, or says why it cannot.
 * A payload that does not map onto one Ledger Live Transaction without loss is
 * refused, never approximated; the refusal reason is for diagnostics, not
 * for the user.
 */
export type ConvertToLedgerLiveTransaction = (
  input: LedgerLiveConversionInput
) => Result.Result<RawTransaction, string>;
