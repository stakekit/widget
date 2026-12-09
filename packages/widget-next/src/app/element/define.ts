import { version } from "./version.ts";
import { YieldWidgetElement } from "./yield-widget-element.ts";

const tagName = "yield-widget";

const versionOf = (definition: CustomElementConstructor) => {
  const defined: unknown = Reflect.get(definition, "version");
  return typeof defined === "string" ? defined : "unknown";
};

/**
 * Defines `<yield-widget>` once per page (ADR draft 0001). When another copy
 * of the widget defined it first, as when the npm build and the CDN file both
 * load, that definition stays, with a warning when its version differs.
 */
export const defineYieldWidget = (): CustomElementConstructor => {
  const existing = customElements.get(tagName);
  if (existing === undefined) {
    customElements.define(tagName, YieldWidgetElement);
    return YieldWidgetElement;
  }
  const other = versionOf(existing);
  if (existing !== YieldWidgetElement && other !== version) {
    console.warn(
      `<yield-widget> is already defined by version ${other}; version ${version} is not used.`
    );
  }
  return existing;
};
