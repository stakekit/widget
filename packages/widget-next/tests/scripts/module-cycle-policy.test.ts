import type { ICruiseResult } from "dependency-cruiser";
import { describe, expect, it } from "vitest";

import { findModuleCycles } from "../../scripts/architecture/module-cycle-policy.ts";
import { resolveModule } from "../../scripts/architecture/module-map.ts";

const module = (source: string, dependencies: ReadonlyArray<string>) =>
  ({
    dependencies: dependencies.map((resolved) => ({ resolved })),
    source,
  }) as ICruiseResult["modules"][number];

describe("Module map", () => {
  it("assigns a collection child its own Module and the collection's root files to the collection", () => {
    expect(resolveModule("src/features/borrow/entry/model/entry.ts")).toBe(
      "src/features/borrow/entry"
    );
    expect(resolveModule("src/features/borrow/index.ts")).toBe(
      "src/features/borrow"
    );
  });

  it("makes each child of a Module layer a Module, and every other layer one Module", () => {
    expect(resolveModule("src/services/zama/internal/sdk.ts")).toBe(
      "src/services/zama"
    );
    expect(resolveModule("src/services/geoblocking.ts")).toBe(
      "src/services/geoblocking.ts"
    );
    expect(resolveModule("src/queries/yields/yields.ts")).toBe(
      "src/queries/yields"
    );
    expect(resolveModule("src/app/element/yield-widget-element.ts")).toBe(
      "src/app"
    );
    expect(resolveModule("src/layouts/compact/shell.ts")).toBe("src/layouts");
    expect(resolveModule("src/ui/parts/button.ts")).toBe("src/ui");
    expect(resolveModule("src/index.ts")).toBe("src/index.ts");
    expect(resolveModule("../widget/src/domain/finance/exact.ts")).toBeNull();
  });
});

describe("Module cycles", () => {
  it("finds cycles between Modules even when the concrete files are acyclic", () => {
    const cycles = findModuleCycles({
      modules: [
        module("src/features/alpha/a.ts", ["src/features/beta/b.ts"]),
        module("src/features/beta/c.ts", ["src/features/alpha/d.ts"]),
      ],
    });

    expect(cycles.map((cycle) => cycle.modules)).toEqual([
      ["src/features/alpha", "src/features/beta"],
    ]);
  });

  it("finds cycles through layers that are one Module", () => {
    const cycles = findModuleCycles({
      modules: [
        module("src/features/alpha/components/a.ts", [
          "src/layouts/compact/shell.ts",
        ]),
        module("src/layouts/dashboard/shell.ts", [
          "src/features/alpha/pages.ts",
        ]),
      ],
    });

    expect(cycles.map((cycle) => cycle.path)).toEqual([
      ["src/features/alpha", "src/layouts", "src/features/alpha"],
    ]);
  });

  it("reports nothing when Module dependencies point one way", () => {
    expect(
      findModuleCycles({
        modules: [
          module("src/features/alpha/a.ts", ["src/features/beta/index.ts"]),
          module("src/features/beta/b.ts", ["src/services/wallet/index.ts"]),
        ],
      })
    ).toEqual([]);
  });
});
