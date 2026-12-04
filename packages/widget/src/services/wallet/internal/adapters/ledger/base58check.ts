import base58 from "bs58";
import { sha256 } from "viem";

/** Base58Check: the payload followed by the first 4 bytes of its double SHA-256. */
export const encodeBase58Check = (payload: Uint8Array): string =>
  base58.encode(
    new Uint8Array([
      ...payload,
      ...sha256(sha256(payload, "bytes"), "bytes").subarray(0, 4),
    ])
  );
