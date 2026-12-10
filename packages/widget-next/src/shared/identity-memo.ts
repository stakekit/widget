/**
 * `fn` remembering its last result per first argument: called again with
 * the same arguments (compared by identity), it returns that result without
 * computing it again. For pure derivations of immutable values, such as
 * query results, that render after render receive the same values.
 */
export const identityMemo = <
  const Args extends readonly [object, ...ReadonlyArray<unknown>],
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
    if (found?.args.every((arg, index) => arg === args[index])) {
      return found.result;
    }
    const result = fn(...args);
    last.set(args[0], { args, result });
    return result;
  };
};
