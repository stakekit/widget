import { Locator } from "effect/ui/testing";

type ChildNode = Locator.Node &
  Readonly<{ _tag?: string; component?: unknown; key?: string }>;

/**
 * The children of `component` a Scene's view places, optionally the one at
 * `key`: a child is a leaf in a Scene, so no element of its own shows.
 */
export const childOf = (component: unknown, key?: string): Locator.Locator =>
  Locator.make(
    key === undefined ? "a child" : `the child at ${key}`,
    <N extends Locator.Node>(root: N): ReadonlyArray<N> => {
      const found: Array<N> = [];
      const walk = (node: ChildNode) => {
        if (
          node._tag === "Child" &&
          node.component === component &&
          (key === undefined || node.key === key)
        ) {
          found.push(node as N);
        }
        for (const child of node.children ?? []) walk(child);
      };
      walk(root);
      return found;
    }
  );
