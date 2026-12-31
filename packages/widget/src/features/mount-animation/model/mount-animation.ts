/**
 * The Widget's mount animation: the frame grows open (the Layout's step)
 * while the Compact Earn page drops in (the Earn page's step). It is done
 * once both are; a page other than Earn has no step of its own.
 */
export type MountAnimationState = Readonly<{
  earnPage: boolean;
  layout: boolean;
}>;

/** A finished step; `all` when the first page is not Earn. */
export type MountAnimationStep = "all" | keyof MountAnimationState;

/**
 * The state a Widget Instance mounts with: done when the host's variant
 * starts finished, and without a layout step when the host disables the
 * frame's reveal.
 */
export const initialMountAnimation = ({
  disableInitLayoutAnimation,
  mountAnimationStartsFinished,
}: Readonly<{
  disableInitLayoutAnimation: boolean;
  mountAnimationStartsFinished: boolean;
}>): MountAnimationState => ({
  earnPage: mountAnimationStartsFinished,
  layout: mountAnimationStartsFinished || disableInitLayoutAnimation,
});

export const isMountAnimationFinished = (state: MountAnimationState) =>
  state.earnPage && state.layout;

/** The state once `step` is done. */
export const completeMountAnimationStep = (
  state: MountAnimationState,
  step: MountAnimationStep
): MountAnimationState =>
  step === "all"
    ? { earnPage: true, layout: true }
    : { ...state, [step]: true };
