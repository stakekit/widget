import { version } from "./version.ts";
import { YieldWidgetElement } from "./yield-widget-element.ts";

const tagName = "yield-widget";

const versionOf = (definition: CustomElementConstructor) => {
  const defined: unknown = Reflect.get(definition, "version");
  return typeof defined === "string" ? defined : "unknown";
};

/**
 * Defines `<yield-widget>` once per page (ADR 0001). When another copy
 * of the widget defined it first, as when the npm build and the CDN file both
 * load, that definition stays, with a warning when its version differs.
 */
export const defineYieldWidget = (): CustomElementConstructor => {
  // Server rendering imports this in Node, which has no registry: the
  // browser defines the element when the same module loads there.
  if (typeof customElements === "undefined") return YieldWidgetElement;
  const existing = customElements.get(tagName);
  if (existing === undefined) {
    customElements.define(tagName, YieldWidgetElement);
    return YieldWidgetElement;
  }
  const other = versionOf(existing);
  if (existing !== YieldWidgetElement && other !== version) {
    // This warns the host before a Widget Instance or its logger exists.
    // @effect-diagnostics-next-line globalConsole:off
    console.warn(
      `<yield-widget> is already defined by version ${other}; version ${version} is not used.`
    );
  }
  return existing;
};
