/**
 * Mobile browsers either shorten the layout viewport or pan a smaller visual
 * viewport over it. Keep the action in the former, above the inset in the
 * latter. Don't change the host's viewport, scroll position or zoom policy.
 */
export const watchAmountViewport = (
  frame: HTMLElement,
  view: Window,
  publish: (inset: number | null) => void
) => {
  const viewport = view.visualViewport;
  if (!viewport) return () => {};
  let initialHeight = 0;
  let current: number | null = null;
  const show = (inset: number | null) => {
    if (current === inset) return;
    current = inset;
    publish(inset);
  };
  const update = () => {
    if (
      viewport.scale !== 1 ||
      viewport.height >= Math.max(initialHeight, view.innerHeight)
    ) {
      show(null);
      return;
    }
    const obscured = view.innerHeight - viewport.height - viewport.offsetTop;
    show(Math.max(0, obscured));
  };
  const start = (event: FocusEvent) => {
    if (
      !(event.target instanceof HTMLInputElement) ||
      event.target.inputMode !== "decimal"
    )
      return;
    initialHeight = view.innerHeight;
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    update();
  };
  const stop = () => {
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
    show(null);
  };
  const leave = (event: FocusEvent) => {
    // A pointer press can blur the field before the click. Moving its
    // target then would cancel the action. A closing keyboard also resizes.
    if (
      event.relatedTarget instanceof HTMLButtonElement &&
      frame.contains(event.relatedTarget)
    )
      return;
    stop();
  };
  const clicked = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("button"))
      stop();
  };
  frame.addEventListener("click", clicked, true);
  frame.addEventListener("focusin", start);
  frame.addEventListener("focusout", leave);
  return () => {
    stop();
    frame.removeEventListener("click", clicked, true);
    frame.removeEventListener("focusin", start);
    frame.removeEventListener("focusout", leave);
  };
};
