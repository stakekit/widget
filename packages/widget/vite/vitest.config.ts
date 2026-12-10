import path from "node:path";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";
import type { InlineConfig } from "vitest/node";

import { emulateMedia, serveImages } from "./browser-commands.ts";
import { stylexPlugin } from "./stylex.ts";
import {
  baseConfig,
  nodePolyfillShims,
  nodePolyfillsPlugin,
  packageRoot,
} from "./vite.config.base.ts";

const browserTestPattern = "tests/**/*.browser.test.ts";
const isolatedTestPattern = "tests/**/*.isolated.test.ts";
const distTestPattern = "tests/**/*.dist.browser.test.ts";
/** The element's tests also run in WebKit (Safari is in the browser floor). */
const elementTestPattern = "tests/app/element/**/*.browser.test.ts";
/** So do the popups' tests: focus, Escape and outside presses differ by engine. */
const overlayTestPattern =
  "tests/ui/components/{alert-dialog,info-tip,modal,overlays-in-host-dialogs,select,tooltip}.browser.test.ts";
const journeysDir = path.join(packageRoot, "tests/journeys");

const testCacheDir = (
  project: "browser" | "dist" | "journeys" | "unit" | "unit-isolated"
) => path.resolve(packageRoot, "node_modules", ".vite", project);

// Every host but the Vitest server resolves to nothing, so images, fonts and
// scripts never reach the real network.
const chromium = playwright({
  launchOptions: {
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
    ],
  },
});

/**
 * Node tests: wallet SDKs that ship CommonJS or untranspiled ESM run through
 * Vite rather than Node's loader.
 */
const nodeTest = {
  environment: "node",
  testTimeout: 5_000,
  server: {
    deps: {
      inline: [/@ledgerhq/, /@solana\/wallet-adapter/, /@tronweb3/, /@zondax/],
    },
  },
} satisfies InlineConfig;

const browser = {
  enabled: true,
  screenshotFailures: false,
  headless: true,
  viewport: { width: 800, height: 900 },
  provider: chromium,
  commands: { emulateMedia, serveImages },
} as const;

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      projects: [
        {
          // Node test files share workers, so the modules they have in common
          // load once per worker. A module mock would leak into later files;
          // widget/no-module-mock-in-shared-test keeps module mocks in
          // *.isolated.test.* files, which get a fresh worker each.
          extends: true,
          cacheDir: testCacheDir("unit"),
          plugins: [...stylexPlugin("runtime")],
          test: {
            ...nodeTest,
            name: "unit",
            isolate: false,
            include: ["tests/**/*.test.ts"],
            exclude: [browserTestPattern, isolatedTestPattern],
          },
        },
        {
          extends: true,
          cacheDir: testCacheDir("unit-isolated"),
          plugins: [...stylexPlugin("runtime")],
          test: {
            ...nodeTest,
            name: "unit-isolated",
            include: [isolatedTestPattern],
          },
        },
        {
          extends: true,
          cacheDir: testCacheDir("browser"),
          plugins: [nodePolyfillsPlugin(), ...stylexPlugin("runtime")],
          // Optimized up front: discovering it mid-run reloads the test page.
          optimizeDeps: {
            include: [
              ...nodePolyfillShims,
              "@effect/vitest",
              "@stylexjs/stylex/lib/stylex-inject",
              "axe-core",
              // The React host dialogs the popups' tests mount them in.
              "@base-ui/react/dialog",
              "@radix-ui/react-dialog",
              "react",
              "vitest-browser-react",
            ],
          },
          test: {
            name: "browser",
            // More than two files at once starves Playwright's user events on
            // a 10-core machine, and CI runners have four cores.
            maxWorkers: 2,
            include: [browserTestPattern],
            exclude: [distTestPattern, "tests/journeys/**"],
            testTimeout: 20_000,
            browser: {
              ...browser,
              instances: [
                { browser: "chromium" },
                {
                  browser: "webkit",
                  provider: playwright(),
                  include: [
                    elementTestPattern,
                    overlayTestPattern,
                    "tests/ui/patterns/select-sheet.browser.test.ts",
                    "tests/ui/kit-shadow-root.browser.test.ts",
                  ],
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
        {
          // The journeys (`tests/journeys`): the Widget mounted as a host
          // mounts it (`support/mount-widget.ts`). Two files at a time, as
          // in the browser project.
          extends: true,
          cacheDir: testCacheDir("journeys"),
          plugins: [nodePolyfillsPlugin(), ...stylexPlugin("runtime")],
          optimizeDeps: {
            include: [
              ...nodePolyfillShims,
              "@effect/vitest",
              "@stylexjs/stylex/lib/stylex-inject",
            ],
          },
          test: {
            name: "journeys",
            dir: journeysDir,
            include: ["**/*.browser.test.ts"],
            maxWorkers: 2,
            testTimeout: 20_000,
            setupFiles: [path.join(journeysDir, "support/setup.ts")],
            browser: {
              ...browser,
              instances: [{ browser: "chromium" }],
            },
          },
        },
      ],
    },
  })
);
