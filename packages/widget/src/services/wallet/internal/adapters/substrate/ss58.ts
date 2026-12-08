import base58 from "bs58";
import { Option, Result } from "effect";
import { Hex } from "effect/encoding";

const publicKeyLength = 32;
const checksumLength = 2;
const hexPublicKey = /^0x[0-9a-fA-F]{64}$/;

const decodeBase58 = Option.liftThrowable((address: string) =>
  base58.decode(address)
);

/**
 * The 32-byte public key an SS58 address (or `0x` + 64 hex digits) encodes.
 * SS58 is base58 of a network prefix (one byte below 64, or two bytes whose
 * first lies in 64–127), the public key and a 2-byte checksum.
 *
 * The checksum is not verified: that needs blake2b, which the widget does not
 * otherwise ship. Callers only compare keys, so a skipped check cannot make two
 * different keys equal; it only lets an address with a corrupt checksum match
 * the key it spells.
 */
const ss58PublicKey = (address: string): Option.Option<Uint8Array> => {
  if (hexPublicKey.test(address)) {
    return Result.getSuccess(Hex.decode(address.slice(2)));
  }
  return decodeBase58(address).pipe(
    Option.flatMap((bytes) => {
      const first = bytes[0];
      if (first === undefined || first > 127) return Option.none();
      const prefixLength = first < 64 ? 1 : 2;
      return bytes.length === prefixLength + publicKeyLength + checksumLength
        ? Option.some(
            bytes.subarray(prefixLength, prefixLength + publicKeyLength)
          )
        : Option.none();
    })
  );
};

/** Whether two Substrate addresses name the same account in any SS58 format. */
export const isSameSubstrateAccount = (a: string, b: string): boolean => {
  const keyA = ss58PublicKey(a);
  const keyB = ss58PublicKey(b);
  return (
    Option.isSome(keyA) &&
    Option.isSome(keyB) &&
    keyA.value.every((byte, index) => byte === keyB.value[index])
  );
};
