import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** A host slot: host content projected into the shadow tree, or `fallback`. */
export const HostSlot = <M, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: { readonly name: "chain-picker" | "footer"; readonly fallback?: C }
) => h.slot.attr("name", options.name).children(options.fallback ?? []);
