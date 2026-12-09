import path from "node:path";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";

import { baseConfig, packageRoot } from "./vite.config.base.ts";

const browserTestPattern = "tests/**/*.browser.test.ts";

const testCacheDir = (project: "browser" | "unit") =>
  path.resolve(packageRoot, "node_modules", ".vite", project);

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
          test: {
            name: "browser",
            // More than two files at once starves Playwright's user events on
            // a 10-core machine, and CI runners have four cores.
            maxWorkers: 2,
            include: [browserTestPattern],
            testTimeout: 20_000,
            browser: {
              enabled: true,
              screenshotFailures: false,
              headless: true,
              viewport: { width: 800, height: 900 },
              instances: [{ browser: "chromium" }],
              // Every host but the Vitest server resolves to nothing, so
              // images, fonts and scripts never reach the real network.
              provider: playwright({
                launchOptions: {
                  args: [
                    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
                  ],
                },
              }),
            },
          },
        },
      ],
    },
  })
);
