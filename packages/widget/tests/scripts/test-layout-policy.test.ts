import { describe, expect, it } from "vitest";

import {
  findMisplacedTestDirectories,
  isTestFile,
} from "../../scripts/architecture/test-layout-policy.ts";

const sourceDirectories = new Set([
  "app",
  "app/element",
  "features",
  "features/borrow",
  "features/borrow/positions",
  "services",
  "services/wallet",
]);

describe("test layout policy", () => {
  it("recognizes Vitest test files by suffix", () => {
    expect(isTestFile("features/borrow/a.test.ts")).toBe(true);
    expect(isTestFile("app/element/a.browser.test.ts")).toBe(true);
    expect(isTestFile("journeys/a.browser.test.ts")).toBe(true);
    expect(isTestFile("journeys/staking/setup.ts")).toBe(false);
  });

  it("accepts test directories that mirror an existing src directory", () => {
    expect(
      findMisplacedTestDirectories({
        sourceDirectories,
        testFiles: [
          "app/element/element.browser.test.ts",
          "features/borrow/positions/a.test.ts",
          "features/borrow/architecture.test.ts",
          "services/wallet/wallet-state.test.ts",
        ],
      })
    ).toEqual([]);
  });

  it("accepts support directories and their descendants", () => {
    expect(
      findMisplacedTestDirectories({
        sourceDirectories,
        testFiles: [
          "fixtures/a.test.ts",
          "mocks/nested/a.test.ts",
          "support/services/a.test.ts",
          "scripts/a.test.ts",
          "journeys/geo-block.browser.test.ts",
          "journeys/staking-flow/staking-flow.browser.test.ts",
        ],
      })
    ).toEqual([]);
  });

  it("reports each directory without a src counterpart once, sorted", () => {
    expect(
      findMisplacedTestDirectories({
        sourceDirectories,
        testFiles: [
          "providers/wallet/a.test.ts",
          "pages-dashboard/b.browser.test.ts",
          "providers/wallet/c.test.ts",
          "features/borrow/architecture/d.test.ts",
          "a-root-level.test.ts",
          "utils/e.test.ts",
        ],
      })
    ).toEqual([
      ".",
      "features/borrow/architecture",
      "pages-dashboard",
      "providers/wallet",
      "utils",
    ]);
  });
});
