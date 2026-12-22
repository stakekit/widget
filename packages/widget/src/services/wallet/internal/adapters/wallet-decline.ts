import { UserRejectedRequestError } from "viem";

import {
  isWalletRejection,
  someWalletError,
} from "../../wallet-cancellation.ts";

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
