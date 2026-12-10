import { describe, expect, expectTypeOf, it } from "vitest";

import {
  defineYieldWidget,
  type YieldWidgetConfiguration,
  type YieldWidgetEventDetails,
  type YieldWidgetEventMap,
  type YieldWidgetEventNames,
  type YieldWidgetProperty,
  yieldWidgetEvents,
  yieldWidgetProperties,
} from "../../src/index.ts";

/**
 * The lists the framework wrappers declare their inputs and outputs from: a
 * wrapper built from them reaches every property and event the element has.
 */
describe("wrapper contract", () => {
  it("lists every property the element defines, once", () => {
    defineYieldWidget();
    const element = document.createElement("yield-widget");
    const prototype = Object.getPrototypeOf(element) as object;
    const accessors = Object.entries(
      Object.getOwnPropertyDescriptors(prototype)
    )
      .filter(([, descriptor]) => descriptor.set !== undefined)
      .map(([name]) => name);

    expect([...yieldWidgetProperties].toSorted()).toEqual(accessors.toSorted());
    expect(new Set(yieldWidgetProperties).size).toBe(
      yieldWidgetProperties.length
    );
  });

  it("covers every configuration field and event in its types", () => {
    expectTypeOf<
      (typeof yieldWidgetProperties)[number]
    >().toEqualTypeOf<YieldWidgetProperty>();
    expectTypeOf<YieldWidgetProperty>().toEqualTypeOf<
      keyof YieldWidgetConfiguration
    >();
    expectTypeOf<keyof YieldWidgetEventNames>().toEqualTypeOf<
      keyof YieldWidgetEventMap
    >();
    expectTypeOf<YieldWidgetEventDetails["chainState"]>().toEqualTypeOf<
      YieldWidgetEventMap["yield-chain-state"]["detail"]
    >();
  });

  it("names each event camelCase without the yield- prefix", () => {
    expect(yieldWidgetEvents).toEqual({
      "yield-track": "track",
      "yield-page-view": "pageView",
      "yield-mount-animation-complete": "mountAnimationComplete",
      "yield-chain-state": "chainState",
      "yield-config-error": "configError",
      "yield-config-warning": "configWarning",
      "yield-error": "error",
    });
  });
});
