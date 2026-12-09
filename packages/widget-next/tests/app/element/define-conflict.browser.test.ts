/**
 * Two copies of the widget on one page: another version defined
 * `<yield-widget>` first. Its own file, so that definition comes first.
 */
import { expect, it, vi } from "vitest";

import { defineYieldWidget } from "../../../src/app/element/define.ts";

class OtherWidget extends HTMLElement {
  static readonly version: string = "9.9.9";
}

it("keeps another version's definition and warns", () => {
  customElements.define("yield-widget", OtherWidget);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  expect(defineYieldWidget()).toBe(OtherWidget);

  expect(customElements.get("yield-widget")).toBe(OtherWidget);
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    `<yield-widget> is already defined by version 9.9.9; version ${__YIELD_WIDGET_VERSION__} is not used.`
  );
  warn.mockRestore();
});

it("keeps a definition of the same version silently", () => {
  // The npm build and the CDN file of one release: two classes, one version.
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  Reflect.set(OtherWidget, "version", __YIELD_WIDGET_VERSION__);

  expect(defineYieldWidget()).toBe(OtherWidget);

  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});
