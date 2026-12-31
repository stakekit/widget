/** How far a scroll gesture asks to move, across and down. */
type Move = Readonly<{ x: number; y: number }>;

/**
 * Whether `target` is an element. By its shape rather than its class: an
 * element moved into another document draws with that window's classes.
 */
const isElement = (target: EventTarget): target is Element =>
  "scrollHeight" in target;

/** Whether `element`'s content overflows it, and scrolls, the way of `move`. */
const scrollsWith = (element: Element, { x, y }: Move): boolean => {
  const across = Math.abs(x) > Math.abs(y);
  const overflows = across
    ? element.scrollWidth > element.clientWidth
    : element.scrollHeight > element.clientHeight;
  // Most of an event's path fits, so its styles are never read.
  if (!overflows) return false;
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  const overflow = across ? style?.overflowX : style?.overflowY;
  return overflow === "auto" || overflow === "scroll";
};

/**
 * Whether a gesture is the widget's to scroll: over an element of its own
 * that scrolls the same way, at its end too, or over one of its open popups,
 * which the kit shows as popovers. The host's slotted content is in the
 * event's path as well, but stays the host's.
 */
const isWidgetScroll = (container: Element, event: Event, move: Move) =>
  event
    .composedPath()
    .some(
      (target) =>
        isElement(target) &&
        container.contains(target) &&
        (target.hasAttribute("popover") || scrollsWith(target, move))
    );

/**
 * Keeps the wheel and touch moves the widget scrolls by inside its shadow
 * root. A host's scroll lock, such as `react-remove-scroll` behind a Radix or
 * shadcn dialog's overlay, listens on `document`, where the event's target is
 * the `<yield-widget>` element: it finds nothing that scrolls and cancels the
 * scroll. Every other wheel and touch move still reaches the page. The
 * listeners are passive: the browser scrolls without waiting for them.
 */
export const guardScroll = (container: HTMLElement): void => {
  const passive = { passive: true };
  const guard = (event: Event, move: Move) => {
    if (isWidgetScroll(container, event, move)) event.stopPropagation();
  };

  container.addEventListener(
    "wheel",
    (event) => {
      // With Ctrl, as a trackpad reports a pinch, it zooms.
      if (event.ctrlKey) return;
      guard(event, { x: event.deltaX, y: event.deltaY });
    },
    passive
  );

  let start: Move = { x: 0, y: 0 };
  container.addEventListener(
    "touchstart",
    ({ touches }) => {
      const touch = touches[0];
      if (touch !== undefined) start = { x: touch.clientX, y: touch.clientY };
    },
    passive
  );
  container.addEventListener(
    "touchmove",
    (event) => {
      const touch = event.touches[0];
      // Two fingers zoom.
      if (touch === undefined || event.touches.length > 1) return;
      guard(event, {
        x: touch.clientX - start.x,
        y: touch.clientY - start.y,
      });
    },
    passive
  );
};
