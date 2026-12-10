import { Result } from "effect";
import { Hex } from "effect/encoding";

import {
  MalformedCbor,
  majorType,
  readContainer,
  readHead,
  type Span,
  writeHead,
} from "./cbor.ts";

/** CDDL's tag for a set, which Conway-era witness sets may use. */
const setTag = 258;

const decodeHex = (hex: string) =>
  Result.getOrThrowWith(
    Hex.decode(hex),
    () => new MalformedCbor({ message: "Expected CBOR hex" })
  );

const concat = (parts: ReadonlyArray<Uint8Array>) => {
  const bytes = new Uint8Array(parts.reduce((size, p) => size + p.length, 0));
  parts.reduce((offset, part) => {
    bytes.set(part, offset);
    return offset + part.length;
  }, 0);
  return bytes;
};

type MapEntry = Readonly<{ key: Uint8Array; value: Uint8Array }>;

/** The entries of the map spanning `span`, as raw bytes in their order. */
const mapEntries = (bytes: Uint8Array, [start, end]: Span) => {
  const map = readContainer(bytes, start, majorType.map);
  if (map.end !== end)
    throw new MalformedCbor({ message: "Unexpected bytes after map" });
  const entries: Array<MapEntry> = [];
  for (let index = 0; index < map.items.length; index += 2) {
    const [key, value] = [map.items[index], map.items[index + 1]];
    if (!key || !value)
      throw new MalformedCbor({ message: "Map entry missing" });
    entries.push({
      key: bytes.subarray(...key),
      value: bytes.subarray(...value),
    });
  }
  return entries;
};

/** Witness set key 0: the vkey witnesses. */
const isVkeyWitnessesKey = ({ key }: MapEntry) => {
  const head = readHead(key, 0);
  return head.major === majorType.unsigned && head.argument === 0;
};

/** Key 0's witnesses, and whether they form a tag-258 set. */
const vkeyWitnesses = ({ value }: MapEntry) => {
  const head = readHead(value, 0);
  const tagged = head.major === majorType.tag;
  if (tagged && head.argument !== setTag) {
    throw new MalformedCbor({
      message: `Unexpected tag ${head.argument} on vkey witnesses`,
    });
  }
  const array = readContainer(
    value,
    tagged ? head.contentStart : 0,
    majorType.array
  );
  if (array.end !== value.length) {
    throw new MalformedCbor({
      message: "Unexpected bytes after vkey witnesses",
    });
  }
  return {
    tagged,
    witnesses: array.items.map((span) => value.subarray(...span)),
  };
};

const mergeWitnesses = (tx: string, walletWitnessSet: string) => {
  const txBytes = decodeHex(tx);
  const walletBytes = decodeHex(walletWitnessSet);

  const walletEntry = mapEntries(walletBytes, [0, walletBytes.length]).find(
    isVkeyWitnessesKey
  );
  if (!walletEntry) return tx;
  const added = vkeyWitnesses(walletEntry);

  // [body, witness set, is_valid, auxiliary data], or before Alonzo
  // [body, witness set, auxiliary data].
  const transaction = readContainer(txBytes, 0, majorType.array);
  const witnessSetSpan = transaction.items[1];
  if (
    transaction.end !== txBytes.length ||
    (transaction.items.length !== 3 && transaction.items.length !== 4) ||
    !witnessSetSpan
  ) {
    throw new MalformedCbor({ message: "Not a Cardano transaction" });
  }
  const entries = mapEntries(txBytes, witnessSetSpan);
  const existingEntry = entries.find(isVkeyWitnessesKey);
  const existing = existingEntry ? vkeyWitnesses(existingEntry) : undefined;

  const known = new Set(existing?.witnesses.map((w) => Hex.encode(w)));
  const witnesses = [...(existing?.witnesses ?? [])];
  for (const witness of added.witnesses) {
    const hex = Hex.encode(witness);
    if (known.has(hex)) continue;
    known.add(hex);
    witnesses.push(witness);
  }
  const vkeyEntry: MapEntry = {
    key: writeHead(majorType.unsigned, 0),
    value: concat([
      ...((existing?.tagged ?? added.tagged)
        ? [writeHead(majorType.tag, setTag)]
        : []),
      writeHead(majorType.array, witnesses.length),
      ...witnesses,
    ]),
  };
  const merged = existingEntry
    ? entries.map((entry) => (entry === existingEntry ? vkeyEntry : entry))
    : [vkeyEntry, ...entries];

  return Hex.encode(
    concat([
      txBytes.subarray(0, witnessSetSpan[0]),
      writeHead(majorType.map, merged.length),
      ...merged.flatMap(({ key, value }) => [key, value]),
      txBytes.subarray(witnessSetSpan[1]),
    ])
  );
};

/**
 * Adds the vkey witnesses of a CIP-30 `signTx` witness set (CBOR hex) to a
 * transaction (CBOR hex). Only the transaction's witness set is re-encoded:
 * body, validity and auxiliary data keep their bytes, so the transaction hash
 * stays the same. Witnesses the transaction already holds are not repeated,
 * and a transaction with a tag-258 set of vkey witnesses keeps it.
 */
export const addVkeyWitnesses = (
  tx: string,
  walletWitnessSet: string
): Result.Result<string, MalformedCbor> =>
  Result.try({
    try: () => mergeWitnesses(tx, walletWitnessSet),
    catch: (cause) =>
      cause instanceof MalformedCbor
        ? cause
        : new MalformedCbor({ message: String(cause) }),
  });
