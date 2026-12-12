import { Equivalence } from "effect";

const sameArgs = Equivalence.Array(Equivalence.strictEqual<unknown>());

/**
 * Keep only the last argument list and result per first object, so changing
 * a search or a price doesn't retain every previous value. For a single
 * object use `memoize` from `effect/Function`.
 */
export const identityMemo = <
  const Args extends readonly [object, unknown, ...ReadonlyArray<unknown>],
  A,
>(
  fn: (...args: Args) => A
) => {
  const last = new WeakMap<
    object,
    { readonly args: Args; readonly result: A }
  >();
  return (...args: Args): A => {
    const found = last.get(args[0]);
    if (found !== undefined && sameArgs(found.args, args)) {
      return found.result;
    }
    const result = fn(...args);
    last.set(args[0], { args, result });
    return result;
  };
};
