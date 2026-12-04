import type { RawSolanaTransaction } from "@ledgerhq/wallet-api-core";
import { VersionedTransaction } from "@solana/web3.js";
import { Result } from "effect";

import { decodeSolanaTransactionToBuffer } from "../solana/transaction";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

/**
 * Ledger Live rejects a Solana transaction whose model kind it does not know
 * before it looks at `raw`; `transfer` is accepted and, with `raw` set, does
 * not change the bytes that get signed.
 */
const rawTransferModel = '{"kind":"transfer","uiState":{}}';

/**
 * Solana is signed as the exact bytes the Yield API built (hex legacy
 * transactions for native staking, base64 v0 elsewhere), passed to Ledger Live
 * as base64 in `raw`. Bytes that are not exactly one serialized Solana
 * transaction are refused.
 */
export const convertSolanaLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  unsignedTransaction,
}) => {
  const { encoding, buffer } =
    decodeSolanaTransactionToBuffer(unsignedTransaction);
  const raw = buffer.toString("base64");

  if (encoding === "base64" && raw !== unsignedTransaction.trim()) {
    return Result.fail("Invalid Solana transaction encoding");
  }

  if (!isExactSolanaTransaction(buffer)) {
    return Result.fail("Invalid Solana transaction");
  }

  const ledgerLiveTransaction: RawSolanaTransaction = {
    family: "solana",
    amount: "0",
    recipient: "",
    model: rawTransferModel,
    raw,
  };

  return Result.succeed(ledgerLiveTransaction);
};

/** True when the bytes are one legacy or v0 transaction with nothing left over. */
const isExactSolanaTransaction = (bytes: Buffer): boolean => {
  if (bytes.length === 0) return false;

  try {
    return Buffer.from(
      VersionedTransaction.deserialize(bytes).serialize()
    ).equals(bytes);
  } catch {
    return false;
  }
};
