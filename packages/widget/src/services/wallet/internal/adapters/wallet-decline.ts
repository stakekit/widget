import { Predicate } from "effect";
import { UserRejectedRequestError } from "viem";

import {
  isWalletRejection,
  someWalletError,
} from "../../wallet-cancellation.ts";

/**
 * How many wallets word a decline when they send another code or none. Not
 * for every family: xBull words a missing key as a rejected request.
 */
export const isWordedDecline: Parameters<typeof someWalletError>[1] = ({
  message,
}) =>
  Predicate.isString(message) &&
  /user (?:rejected|rejects|denied)|request rejected/i.test(message);

/**
 * Turns the way one wallet family words a decline into EIP-1193's rejection,
 * which every caller recognizes. Any other error passes through unchanged.
 */
export const asWalletRejection =
  (declined: Parameters<typeof someWalletError>[1]) =>
  (cause: unknown): unknown =>
    !isWalletRejection(cause) && someWalletError(cause, declined)
      ? new UserRejectedRequestError(
          cause instanceof Error ? cause : new Error("The user declined")
        )
      : cause;
