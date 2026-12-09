import path from "node:path";

import type { UserConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

import packageManifest from "../package.json" with { type: "json" };

export const packageRoot = path.resolve(import.meta.dirname, "..");

/** The old package, read through `#legacy/*` until cutover. */
export const legacyPackageRoot = path.resolve(packageRoot, "..", "widget");

/**
 * Wallet code reads Node's `Buffer` as a global (Solana, Ledger Live), and
 * TON's cell codec reaches `crypto` and `stream`, as in the old package
 * (`tests/services/wallet/wallet-families.browser.test.ts`). Every config
 * that compiles the package lists it; `journeys-legacy` has the old package's.
 */
export const nodePolyfillsPlugin = () =>
  nodePolyfills({ include: ["buffer", "crypto", "stream"] });

/** The polyfills' shims: discovering one mid-run reloads a test page. */
export const nodePolyfillShims = [
  "vite-plugin-node-polyfills/shims/buffer",
  "vite-plugin-node-polyfills/shims/global",
  "vite-plugin-node-polyfills/shims/process",
];

/**
 * What every Vite and Vitest config of the package shares. `#legacy/<path>`
 * resolves to `packages/widget/src/<path>`, as the `paths` entry in
 * tsconfig.json does for type checking; dependency-cruiser limits it to the
 * old domain, services, generated and shared layers.
 */
export const baseConfig = {
  root: packageRoot,
  // The version `defineYieldWidget()` compares with another definition's.
  define: { __YIELD_WIDGET_VERSION__: JSON.stringify(packageManifest.version) },
  resolve: {
    alias: [
      {
        find: /^#legacy\//,
        replacement: `${path.join(legacyPackageRoot, "src")}/`,
      },
    ],
  },
  server: {
    // The package and the old package it reads through `#legacy/*`.
    fs: { allow: [packageRoot, legacyPackageRoot] },
  },
} satisfies UserConfig;
