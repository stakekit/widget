import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";

import type { HostConfiguration } from "../../../src/services/config/host-configuration.ts";
import { decodeHostConfiguration } from "../../../src/services/config/host-decode.ts";
import type { WidgetLayout } from "../../../src/services/config/widget-config-model.ts";
import { getTestWidgetConfig } from "../../support/widget-config.ts";

const layoutTable: ReadonlyArray<
  readonly [
    name: string,
    options: Pick<HostConfiguration, "layout">,
    layout: WidgetLayout,
  ]
> = [
  ["no layout", {}, "Compact"],
  ['layout "compact"', { layout: "compact" }, "Compact"],
  ['layout "dashboard"', { layout: "dashboard" }, "Dashboard"],
];

describe("Layout decoding", () => {
  for (const [name, options, layout] of layoutTable) {
    it(`selects the ${layout} Layout from ${name}`, () => {
      expect(
        getTestWidgetConfig({ apiKey: "api-key", ...options }).layout
      ).toBe(layout);
    });
  }

  it("lets Borrow through when layout selects the Dashboard Layout", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      borrowEnabled: true,
      layout: "dashboard",
    });

    expect(Result.isFailure(result)).toBe(false);
  });

  it("reports layout as the path when Borrow lacks the Dashboard Layout", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      borrowEnabled: true,
      layout: "compact",
    });

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.issues).toEqual(["borrow-requires-dashboard"]);
      expect(result.failure.issuePaths).toEqual(["layout"]);
    }
  });

  it("rejects an unknown layout", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      layout: "wide",
    });

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.issuePaths).toEqual(["layout"]);
    }
  });
});
