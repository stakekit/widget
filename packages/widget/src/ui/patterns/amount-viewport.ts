/**
 * Mobile browsers either shorten the layout viewport or pan a smaller visual
 * viewport over it. Keep the action in the former, above the inset in the
 * latter. Don't change the host's viewport, scroll position or zoom policy.
 */
export const watchAmountViewport = (frame: HTMLElement, view: Window) => {
  const viewport = view.visualViewport;
  if (!viewport) return () => {};
  const inset = "--sk-keyboard-inset";
  let initialHeight = 0;
  const reset = () => {
    frame.removeAttribute("data-sk-keyboard");
    frame.style.removeProperty(inset);
  };
  const update = () => {
    if (
      viewport.scale !== 1 ||
      viewport.height >= Math.max(initialHeight, view.innerHeight)
    ) {
      reset();
      return;
    }
    const obscured = view.innerHeight - viewport.height - viewport.offsetTop;
    frame.toggleAttribute("data-sk-keyboard", true);
    frame.style.setProperty(inset, `${Math.max(0, obscured)}px`);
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
    reset();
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
