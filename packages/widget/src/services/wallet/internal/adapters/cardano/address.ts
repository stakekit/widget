import { Option, Result } from "effect";
import { Hex } from "effect/encoding";

/** BIP-173's bech32: data characters, checksum generator and constant. */
const charset = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const generator = [
  0x3b_6a_57_b2, 0x26_50_8e_6d, 0x1e_a1_19_fa, 0x3d_42_33_dd, 0x2a_14_62_b3,
];

const polymod = (values: ReadonlyArray<number>) => {
  let checksum = 1;
  for (const value of values) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1_ff_ff_ff) << 5) ^ value;
    generator.forEach((term, bit) => {
      if ((top >>> bit) & 1) checksum ^= term;
    });
  }
  return checksum;
};

const expandPrefix = (prefix: string) => {
  const codes = Array.from(prefix, (char) => char.charCodeAt(0));
  return [...codes.map((code) => code >>> 5), 0, ...codes.map((c) => c & 31)];
};

/** Regroups bytes as 5-bit words, zero-padding the last one. */
const toWords = (bytes: Uint8Array) => {
  const words: Array<number> = [];
  let accumulator = 0;
  let bits = 0;
  for (const byte of bytes) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      words.push((accumulator >>> bits) & 31);
    }
  }
  if (bits > 0) words.push((accumulator << (5 - bits)) & 31);
  return words;
};

/** Bech32 without BIP-173's 90-character limit, which Cardano addresses exceed. */
const encodeBech32 = (prefix: string, bytes: Uint8Array) => {
  const words = toWords(bytes);
  const checksum =
    polymod([...expandPrefix(prefix), ...words, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksumWords = [25, 20, 15, 10, 5, 0].map(
    (shift) => (checksum >>> shift) & 31
  );
  return `${prefix}1${[...words, ...checksumWords]
    .map((word) => charset[word])
    .join("")}`;
};

/** The prefix of a lowercase bech32 string whose checksum holds. */
const bech32Prefix = (input: string) => {
  const separator = input.lastIndexOf("1");
  if (input !== input.toLowerCase() || separator < 1) return Option.none();
  const words = Array.from(input.slice(separator + 1), (char) =>
    charset.indexOf(char)
  );
  if (words.length < 6 || words.includes(-1)) return Option.none();
  const prefix = input.slice(0, separator);
  return polymod([...expandPrefix(prefix), ...words]) === 1
    ? Option.some(prefix)
    : Option.none();
};

const shelleyPrefixes: ReadonlyArray<string> = [
  "addr",
  "addr_test",
  "stake",
  "stake_test",
];

/** Whether a bech32 address belongs to a test network (Preprod, Preview). */
export const isTestnetAddress = (address: string) =>
  /^(?:addr|stake)_test1/.test(address);

/**
 * The bech32 form (CIP-19) of an address a CIP-30 wallet returns: raw address
 * bytes as hex, or bech32 from wallets that already encode it. Byron and
 * unknown address types have no bech32 form.
 */
export const toBech32Address = (
  address: string
): Result.Result<string, string> => {
  if (
    Option.exists(bech32Prefix(address), (p) => shelleyPrefixes.includes(p))
  ) {
    return Result.succeed(address);
  }
  return Result.flatMap(
    Result.mapError(Hex.decode(address), () => "Address is not hex"),
    (bytes) => {
      const header = bytes[0];
      if (header === undefined) return Result.fail("Address is empty");
      const type = header >>> 4;
      const mainnet = (header & 0x0f) === 1;
      if (type <= 7) {
        return Result.succeed(
          encodeBech32(mainnet ? "addr" : "addr_test", bytes)
        );
      }
      if (type === 14 || type === 15) {
        return Result.succeed(
          encodeBech32(mainnet ? "stake" : "stake_test", bytes)
        );
      }
      return Result.fail(`Address type ${type} has no bech32 form`);
    }
  );
};
