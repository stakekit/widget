import { Data } from "effect";

/**
 * The CBOR (RFC 8949) the widget needs to edit a Cardano transaction without
 * re-encoding it: item boundaries as byte spans, and item heads to write.
 * Readers throw `MalformedCbor` on bytes that are not well-formed CBOR.
 */

export class MalformedCbor extends Data.TaggedError("MalformedCbor")<{
  readonly message: string;
}> {}

/** Where an item starts and where it ends (exclusive) in its bytes. */
export type Span = readonly [start: number, end: number];

export const majorType = {
  unsigned: 0,
  bytes: 2,
  text: 3,
  array: 4,
  map: 5,
  tag: 6,
  simple: 7,
} as const;

/** An item's head: major type, argument, and where its content starts. */
type Head = Readonly<{
  major: number;
  /** The length, count, value or tag number; null when indefinite. */
  argument: number | null;
  contentStart: number;
}>;

const byteAt = (bytes: Uint8Array, offset: number) => {
  const byte = bytes[offset];
  if (byte === undefined)
    throw new MalformedCbor({ message: "Unexpected end of CBOR" });
  return byte;
};

const breakByte = 0xff;

export const readHead = (bytes: Uint8Array, offset: number): Head => {
  const initial = byteAt(bytes, offset);
  const major = initial >>> 5;
  const info = initial & 0x1f;
  if (info < 24) return { major, argument: info, contentStart: offset + 1 };
  if (info <= 27) {
    const size = 2 ** (info - 24);
    let argument = 0;
    for (let index = 1; index <= size; index++) {
      argument = argument * 256 + byteAt(bytes, offset + index);
    }
    return { major, argument, contentStart: offset + 1 + size };
  }
  // Indefinite lengths exist for strings, arrays and maps; 0xff is a break.
  if (info === 31 && major >= majorType.bytes && major <= majorType.map) {
    return { major, argument: null, contentStart: offset + 1 };
  }
  throw new MalformedCbor({
    message: `Unexpected CBOR initial byte ${initial}`,
  });
};

/** The spans of the elements of an array, or of the keys and values of a map. */
export const readContainer = (
  bytes: Uint8Array,
  offset: number,
  major: typeof majorType.array | typeof majorType.map
): { readonly items: ReadonlyArray<Span>; readonly end: number } => {
  const head = readHead(bytes, offset);
  if (head.major !== major) {
    throw new MalformedCbor({ message: `Expected CBOR major type ${major}` });
  }
  const items: Array<Span> = [];
  let position = head.contentStart;
  const more = () =>
    head.argument === null
      ? byteAt(bytes, position) !== breakByte
      : items.length < head.argument * (major === majorType.map ? 2 : 1);
  while (more()) {
    const end = itemEnd(bytes, position);
    items.push([position, end]);
    position = end;
  }
  if (major === majorType.map && items.length % 2 !== 0) {
    throw new MalformedCbor({ message: "CBOR map has a key without a value" });
  }
  return { items, end: head.argument === null ? position + 1 : position };
};

/** Where the item at `offset` ends. */
const itemEnd = (bytes: Uint8Array, offset: number): number => {
  const head = readHead(bytes, offset);
  switch (head.major) {
    case majorType.bytes:
    case majorType.text: {
      if (head.argument !== null) {
        const end = head.contentStart + head.argument;
        if (end > bytes.length) {
          throw new MalformedCbor({ message: "Unexpected end of CBOR" });
        }
        return end;
      }
      let position = head.contentStart;
      while (byteAt(bytes, position) !== breakByte) {
        const chunk = readHead(bytes, position);
        if (chunk.major !== head.major || chunk.argument === null) {
          throw new MalformedCbor({ message: "Invalid CBOR string chunk" });
        }
        position = itemEnd(bytes, position);
      }
      return position + 1;
    }
    case majorType.array:
    case majorType.map:
      return readContainer(bytes, offset, head.major).end;
    case majorType.tag:
      return itemEnd(bytes, head.contentStart);
    default:
      // Integers, simple values and floats are all head.
      return head.contentStart;
  }
};

/** The shortest head for `major` with `argument`. */
export const writeHead = (major: number, argument: number): Uint8Array => {
  const type = major << 5;
  if (argument < 24) return Uint8Array.of(type | argument);
  const size = [1, 2, 4, 8].find((bytes) => argument < 2 ** (bytes * 8)) ?? 8;
  const head = new Uint8Array(1 + size);
  head[0] = type | (24 + Math.log2(size));
  let rest = argument;
  for (let index = size; index >= 1; index--) {
    head[index] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return head;
};
