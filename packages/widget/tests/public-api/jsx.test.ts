import type { JSX as PreactJSX } from "preact";
import type { JSX as SolidJSX } from "solid-js";
import { expectTypeOf, it } from "vitest";

import type {
  YieldWidgetConfiguration,
  YieldWidgetEventMap,
} from "../../src/index.ts";

/**
 * React's JSX is named through its global namespace (`React`): the widget's
 * tests import no React outside the host-dialog pages.
 *
 * `/jsx`, `/jsx/preact` and `/jsx/solid` (`src/public-api/jsx*.d.ts`) put
 * `<yield-widget>` in each framework's `IntrinsicElements`; the packed
 * consumers in `tests/package-types` compile JSX against them.
 */
it("types <yield-widget> in React, Preact and Solid JSX", () => {
  type ReactProps = React.JSX.IntrinsicElements["yield-widget"];
  type PreactProps = PreactJSX.IntrinsicElements["yield-widget"];
  type SolidProps = SolidJSX.IntrinsicElements["yield-widget"];

  expectTypeOf<ReactProps["layout"]>().toEqualTypeOf<
    YieldWidgetConfiguration["layout"]
  >();
  expectTypeOf<PreactProps["apiKey"]>().toEqualTypeOf<string>();
  expectTypeOf<SolidProps["appearance"]>().toEqualTypeOf<
    YieldWidgetConfiguration["appearance"]
  >();
  expectTypeOf<NonNullable<ReactProps["onyield-chain-state"]>>()
    .parameter(0)
    .toEqualTypeOf<YieldWidgetEventMap["yield-chain-state"]>();
  expectTypeOf<NonNullable<PreactProps["onyield-track"]>>()
    .parameter(0)
    .toEqualTypeOf<YieldWidgetEventMap["yield-track"]>();
  expectTypeOf<NonNullable<SolidProps["on:yield-error"]>>()
    .parameter(0)
    .toEqualTypeOf<YieldWidgetEventMap["yield-error"]>();
});
