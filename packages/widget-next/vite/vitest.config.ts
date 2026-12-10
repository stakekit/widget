import path from "node:path";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";

import { getConfig as getLegacyViteConfig } from "../../widget/vite/vite.config.base.ts";
import { emulateMedia, serveImages } from "./browser-commands.ts";
import { stylexPlugin } from "./stylex.ts";
import {
  baseConfig,
  legacyPackageRoot,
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
const journeySupport = path.join(journeysDir, "support");

const testCacheDir = (
  project:
    | "browser"
    | "dist"
    | "journeys-legacy"
    | "journeys-next"
    | "unit"
    | "unit-isolated"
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
} as const;

const browser = {
  enabled: true,
  screenshotFailures: false,
  headless: true,
  viewport: { width: 800, height: 900 },
  provider: chromium,
  commands: { emulateMedia, serveImages },
} as const;

/**
 * What both journey projects share: the copied journeys (`tests/journeys`),
 * run two files at a time as the old browser project runs them. More than
 * two at once starves Playwright's user events on a 10-core machine, and CI
 * runners have four cores.
 */
const journeyTest = (adapter: "legacy" | "next") => ({
  name: `journeys-${adapter}`,
  dir: journeysDir,
  include: ["**/*.browser.test.ts"],
  maxWorkers: 2,
  testTimeout: 20_000,
  browser: {
    ...browser,
    instances: [{ browser: "chromium" as const }],
  },
});

/** `mountWidget`'s adapter for a journey project (`tests/journeys/support`). */
const journeyAdapter = (file: string) => ({
  find: /^#journey-adapter$/,
  replacement: path.join(journeySupport, file),
});

/**
 * `journeys-legacy` compiles the old package's source with its own Vite
 * config (React, React Compiler, StyleX with runtime injection, Node
 * polyfills, its dependency pre-bundling), rooted at the old package as its
 * browser project is. The legacy adapter renders `SKApp` from it.
 */
const legacyJourneysProject = mergeConfig(
  getLegacyViteConfig(undefined, { stylexInjection: "runtime" })({
    command: "serve",
    mode: "test",
  }),
  {
    cacheDir: testCacheDir("journeys-legacy"),
    resolve: {
      alias: [journeyAdapter("legacy/adapter.tsx")],
      // The mock wallets are built from the same wagmi and viem as the old
      // Widget that connects them.
      dedupe: ["@wagmi/connectors", "@wagmi/core", "viem", "wagmi"],
    },
    server: {
      fs: {
        allow: [
          packageRoot,
          legacyPackageRoot,
          path.resolve(packageRoot, "..", "..", "node_modules"),
        ],
      },
    },
    test: {
      ...journeyTest("legacy"),
      setupFiles: [
        path.join(journeySupport, "legacy/setup.ts"),
        path.join(journeySupport, "setup.ts"),
      ],
    },
  }
);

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
              "react/jsx-dev-runtime",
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
        legacyJourneysProject,
        {
          extends: true,
          cacheDir: testCacheDir("journeys-next"),
          plugins: [nodePolyfillsPlugin(), ...stylexPlugin("runtime")],
          optimizeDeps: {
            include: [
              ...nodePolyfillShims,
              "@effect/vitest",
              "@stylexjs/stylex/lib/stylex-inject",
            ],
          },
          // The old package's `.env.test` holds the API settings the
          // journeys and the widget's default configuration read.
          envDir: legacyPackageRoot,
          resolve: { alias: [journeyAdapter("next/adapter.ts")] },
          test: {
            ...journeyTest("next"),
            setupFiles: [path.join(journeySupport, "setup.ts")],
          },
        },
      ],
    },
  })
);
