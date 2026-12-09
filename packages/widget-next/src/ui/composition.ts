/**
 * The Design System's composition interface, for application composition
 * only (spec §6): the theme root and theme resolution for a color scheme,
 * Appearance Preset, Presentation Settings and host Appearance; the
 * operating system's display preferences; and the overlay stack.
 */
import { Context, Effect, Queue, Stream } from "effect";
import { Subscription } from "effect/ui";

export {
  appearancePresets,
  presetColorScheme,
  resolveColorRoles,
} from "./theme/appearance-presets.ts";
export type { ColorScheme } from "./theme/color-schemes.ts";
export { DisplayPreferences } from "./theme/display-preferences.ts";
export {
  type PresentationSettings,
  ThemeRoot,
  type ThemeSettings,
} from "./theme/theme-root.ts";
export type { ColorRole } from "./tokens/color.stylex.ts";

type OverlayEntry = Readonly<{ escape: () => void }>;

/**
 * The open popups of a Widget Instance, topmost last (spec §6). Each popup
 * registers while open (`overlayEntry`). When Escape is pressed inside the
 * widget and a popup is open, the element's guard stops the key from
 * reaching the host and closes the topmost popup through its owner.
 */
export class OverlayStack extends Context.Service<
  OverlayStack,
  {
    /** Whether a popup is open. */
    readonly isOpen: () => boolean;
    /** Asks the topmost popup's owner to close it. */
    readonly escape: () => void;
    /** Registers a popup while the Stream runs; emits when Escape closes it. */
    readonly register: () => Stream.Stream<void>;
  }
>()("@stakekit/widget-next/ui/OverlayStack") {
  /** An empty stack, for one Widget Instance. */
  static readonly make = (): OverlayStack["Service"] => {
    const entries: Array<OverlayEntry> = [];
    return OverlayStack.of({
      isOpen: () => entries.length > 0,
      escape: () => entries.at(-1)?.escape(),
      register: () =>
        Stream.callback<void>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const entry: OverlayEntry = {
                escape: () => Queue.offerUnsafe(queue, undefined),
              };
              entries.push(entry);
              return entry;
            }),
            (entry) =>
              Effect.sync(() => {
                const index = entries.indexOf(entry);
                if (index >= 0) entries.splice(index, 1);
              })
          )
        ),
    });
  };
}

/**
 * The Subscription an open popup's owner declares: it holds the popup's
 * place in the overlay stack and sends `onEscape` when Escape closes it.
 */
export const overlayEntry = <Msg>(
  id: string,
  onEscape: () => Msg
): Subscription.Subscription<Msg, OverlayStack> =>
  Subscription.make("yield-widget/overlay", id, () =>
    Stream.unwrap(OverlayStack.useSync((stack) => stack.register())).pipe(
      Stream.map(onEscape)
    )
  );
