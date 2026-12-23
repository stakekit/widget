export function formatAddress(
  address: string,
  opts?: { leadingChars: number; trailingChars: number }
): string {
  const leadingChars = opts?.leadingChars ?? 4;
  const trailingChars = opts?.trailingChars ?? 4;

  return address.length < leadingChars + trailingChars
    ? address
    : `${address.substring(0, leadingChars)}\u2026${address.substring(
        address.length - trailingChars
      )}`;
}

/** A transaction hash shortened to read at a glance, such as "0x1234…cdef". */
export const formatTransactionHash = (hash: string): string =>
  formatAddress(hash, { leadingChars: 6, trailingChars: 4 });

/**
 * The items under each key, in their order, as `Map.groupBy` (Safari 17.4,
 * Chrome 117), which is newer than the browser floor.
 */
export const groupBy = <K, A>(
  items: Iterable<A>,
  keyOf: (item: A) => K
): Map<K, Array<A>> => {
  const groups = new Map<K, Array<A>>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return groups;
};
