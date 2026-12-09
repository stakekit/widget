/**
 * The focused element, inside open shadow roots too: `document.activeElement`
 * stops at the shadow host of `<yield-widget>`.
 */
export const focusedElement = (): Element | null => {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
};
