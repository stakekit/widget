import type { RawTezosTransaction } from "@ledgerhq/wallet-api-core";
import { Data, Result } from "effect";
import { hexToBytes } from "viem";

import { encodeBase58Check } from "./base58check";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

/**
 * The Yield API's Tezos payload is the node-forged operation group, unsigned:
 * a 32-byte branch followed by its manager operations, in the binary encoding
 * of the current protocol. Only the shapes `tezos-native-staking` builds are
 * accepted: `[delegation]`, or `[reveal, delegation]` for an unrevealed
 * account. The reveal is dropped because Ledger Live prepends its own. A zero
 * fee or gas limit is omitted so Ledger Live estimates it.
 */
export const convertTezosLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  unsignedTransaction,
}) =>
  /^(?:[0-9a-f]{2})+$/i.test(unsignedTransaction)
    ? Result.try({
        try: () => decodeOperationGroup(hexToBytes(`0x${unsignedTransaction}`)),
        catch: (error) => {
          if (error instanceof MalformedOperation) {
            return `Invalid Tezos operation: ${error.reason}`;
          }
          throw error;
        },
      }).pipe(Result.flatMap(toLedgerTezosTransaction))
    : Result.fail("Tezos payload is not forged operation bytes");

const toLedgerTezosTransaction = (
  operations: ReadonlyArray<ManagerOperation>
): Result.Result<RawTezosTransaction, string> => {
  const delegation = operations.at(-1);
  const precedingOperations = operations.slice(0, -1);
  if (
    delegation?.kind !== "delegation" ||
    precedingOperations.length > 1 ||
    precedingOperations.some((operation) => operation.kind !== "reveal")
  ) {
    return Result.fail(
      `Unsupported Tezos operations: ${operations.map((operation) => operation.kind).join(", ")}`
    );
  }

  if (operations.some((operation) => operation.source !== delegation.source)) {
    return Result.fail("Tezos operations have different sources");
  }

  return Result.succeed({
    family: "tezos",
    ...(delegation.delegate === undefined
      ? { mode: "undelegate", recipient: "" }
      : { mode: "delegate", recipient: delegation.delegate }),
    amount: "0",
    ...(delegation.fee === 0n ? {} : { fees: delegation.fee.toString() }),
    ...(delegation.gasLimit === 0n
      ? {}
      : { gasLimit: delegation.gasLimit.toString() }),
  });
};

type ManagerOperation =
  | { readonly kind: "reveal"; readonly source: string }
  | {
      readonly kind: "delegation";
      readonly source: string;
      readonly fee: bigint;
      readonly gasLimit: bigint;
      readonly delegate: string | undefined;
    };

class MalformedOperation extends Data.TaggedError("MalformedOperation")<{
  readonly reason: string;
}> {}

const BRANCH_LENGTH = 32;
const REVEAL_TAG = 107;
const DELEGATION_TAG = 110;
const BLS_SIGNATURE_LENGTH = 96;
// The manager fields a reveal or delegation carries (fee, counter, gas limit,
// storage limit) are int64-bounded in the protocol (tez amounts are int64
// mutez; gas and storage are capped far lower per operation), and a 64-bit
// natural takes at most ceil(64 / 7) = 10 Zarith bytes.
const ZARITH_MAX_BYTES = 10;

// public_key_hash: one tag byte, then a 20-byte hash.
const PUBLIC_KEY_HASH_LENGTH = 20;
const PUBLIC_KEY_HASH_PREFIXES: Readonly<Record<number, Uint8Array>> = {
  0: Uint8Array.of(6, 161, 159), // tz1, ed25519
  1: Uint8Array.of(6, 161, 161), // tz2, secp256k1
  2: Uint8Array.of(6, 161, 164), // tz3, p256
  3: Uint8Array.of(6, 161, 166), // tz4, bls12-381
};

// public_key: one tag byte, then the key.
const PUBLIC_KEY_LENGTHS: Readonly<Record<number, number>> = {
  0: 32,
  1: 33,
  2: 33,
  3: 48,
};

const decodeOperationGroup = (
  bytes: Uint8Array
): ReadonlyArray<ManagerOperation> => {
  const reader = makeReader(bytes);
  reader.take(BRANCH_LENGTH);

  const operations: Array<ManagerOperation> = [];
  while (!reader.done()) {
    operations.push(decodeManagerOperation(reader));
  }
  return operations;
};

const decodeManagerOperation = (reader: Reader): ManagerOperation => {
  const tag = reader.byte();
  if (tag !== REVEAL_TAG && tag !== DELEGATION_TAG) {
    throw new MalformedOperation({
      reason: `unsupported operation tag ${tag}`,
    });
  }

  const source = readPublicKeyHash(reader);
  const fee = reader.zarith();
  reader.zarith(); // counter: Ledger Live sets its own
  const gasLimit = reader.zarith();
  reader.zarith(); // storage limit: a reveal or delegation uses no storage

  if (tag === REVEAL_TAG) {
    const keyLength = PUBLIC_KEY_LENGTHS[reader.byte()];
    if (keyLength === undefined) {
      throw new MalformedOperation({ reason: "unknown public key type" });
    }
    reader.take(keyLength);
    if (readPresence(reader)) {
      reader.take(BLS_SIGNATURE_LENGTH);
    }
    return { kind: "reveal", source };
  }

  const delegate = readPresence(reader) ? readPublicKeyHash(reader) : undefined;
  return { kind: "delegation", source, fee, gasLimit, delegate };
};

const readPresence = (reader: Reader): boolean => {
  const flag = reader.byte();
  if (flag !== 0x00 && flag !== 0xff) {
    throw new MalformedOperation({ reason: `invalid option flag ${flag}` });
  }
  return flag === 0xff;
};

const readPublicKeyHash = (reader: Reader): string => {
  const prefix = PUBLIC_KEY_HASH_PREFIXES[reader.byte()];
  if (prefix === undefined) {
    throw new MalformedOperation({ reason: "unknown public key hash type" });
  }
  return encodeBase58Check(
    new Uint8Array([...prefix, ...reader.take(PUBLIC_KEY_HASH_LENGTH)])
  );
};

type Reader = {
  readonly byte: () => number;
  readonly done: () => boolean;
  readonly take: (length: number) => Uint8Array;
  readonly zarith: () => bigint;
};

const makeReader = (bytes: Uint8Array): Reader => {
  let offset = 0;

  const take = (length: number): Uint8Array => {
    if (offset + length > bytes.length) {
      throw new MalformedOperation({ reason: "unexpected end of bytes" });
    }
    const slice = bytes.subarray(offset, offset + length);
    offset += length;
    return slice;
  };

  const byte = (): number => {
    const value = bytes[offset];
    if (value === undefined) {
      throw new MalformedOperation({ reason: "unexpected end of bytes" });
    }
    offset += 1;
    return value;
  };

  // Zarith natural: little-endian groups of 7 bits, high bit set on all but
  // the last byte.
  const zarith = (): bigint => {
    const window = bytes.subarray(offset, offset + ZARITH_MAX_BYTES);
    const last = window.findIndex((next) => (next & 0x80) === 0);
    if (last === -1) {
      throw new MalformedOperation({
        reason:
          window.length < ZARITH_MAX_BYTES
            ? "unexpected end of bytes"
            : "Zarith number too long",
      });
    }
    return take(last + 1).reduceRight(
      (value, next) => (value << 7n) | BigInt(next & 0x7f),
      0n
    );
  };

  return { byte, done: () => offset === bytes.length, take, zarith };
};
