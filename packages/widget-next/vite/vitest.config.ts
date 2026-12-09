import path from "node:path";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";

import { stylexPlugin } from "./stylex.ts";
import { baseConfig, packageRoot } from "./vite.config.base.ts";

const browserTestPattern = "tests/**/*.browser.test.ts";
const distTestPattern = "tests/**/*.dist.browser.test.ts";
/** The element's tests also run in WebKit (Safari is in the browser floor). */
const elementTestPattern = "tests/app/element/**/*.browser.test.ts";

const testCacheDir = (project: "browser" | "dist" | "unit") =>
  path.resolve(packageRoot, "node_modules", ".vite", project);

// Every host but the Vitest server resolves to nothing, so images, fonts and
// scripts never reach the real network.
const chromium = playwright({
  launchOptions: {
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
    ],
  },
});

const browser = {
  enabled: true,
  screenshotFailures: false,
  headless: true,
  viewport: { width: 800, height: 900 },
  provider: chromium,
} as const;

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      projects: [
        {
          // Node test files share workers, so the modules they have in common
          // load once per worker. A module mock would leak into later files;
          // widget/no-module-mock-in-shared-test rejects one.
          extends: true,
          cacheDir: testCacheDir("unit"),
          plugins: [stylexPlugin("runtime")],
          test: {
            name: "unit",
            environment: "node",
            isolate: false,
            testTimeout: 5_000,
            include: ["tests/**/*.test.ts"],
            exclude: [browserTestPattern],
          },
        },
        {
          extends: true,
          cacheDir: testCacheDir("browser"),
          plugins: [stylexPlugin("runtime")],
          // Optimized up front: discovering it mid-run reloads the test page.
          optimizeDeps: {
            include: ["@effect/vitest", "@stylexjs/stylex/lib/stylex-inject"],
          },
          test: {
            name: "browser",
            // More than two files at once starves Playwright's user events on
            // a 10-core machine, and CI runners have four cores.
            maxWorkers: 2,
            include: [browserTestPattern],
            exclude: [distTestPattern],
            testTimeout: 20_000,
            browser: {
              ...browser,
              instances: [
                { browser: "chromium" },
                {
                  browser: "webkit",
                  provider: playwright(),
                  include: [elementTestPattern],
                },
              ],
            },
          },
        },
        {
          // The built package (`dist`, from `build:package`): the split StyleX
          // CSS and the self-defining CDN file exist only in a build.
          extends: true,
          cacheDir: testCacheDir("dist"),
          test: {
            name: "dist",
            maxWorkers: 2,
            include: [distTestPattern],
            testTimeout: 20_000,
            browser: {
              ...browser,
              instances: [
                { browser: "chromium" },
                { browser: "webkit", provider: playwright() },
              ],
            },
          },
        },
      ],
    },
  })
);
