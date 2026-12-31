import type { Html } from "effect/ui/html";

import { Entrance } from "../../../ui/index.ts";

/**
 * A tab page that drops in as it mounts: slowly after the frame opens on the
 * Widget's first mount, briefly after that; at once (`still`) while the host
 * disables the first mount's animation. Returns the element's builder: the
 * caller adds the page. `onEntered` is the Compact Earn page's mount
 * animation step.
 */
export const MountAnimatedPage = <M>(
  h: Html.H<M>,
  {
    mountAnimationFinished,
    still = false,
    onEntered,
  }: Readonly<{
    /** Whether the mount animation was done as the page mounted. */
    mountAnimationFinished: boolean;
    still?: boolean;
    onEntered?: NoInfer<M> | undefined;
  }>
) => {
  const stage = (() => {
    if (mountAnimationFinished) return "later";
    return still ? "still" : "first";
  })();
  return Entrance(h, { stage, onEntered });
};
