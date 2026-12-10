import path from "node:path";

import type { UserConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

import packageManifest from "../package.json" with { type: "json" };

export const packageRoot = path.resolve(import.meta.dirname, "..");

/**
 * The old package: the `journeys-legacy` project renders it, and its `.env`
 * files hold the API settings until cutover.
 */
export const legacyPackageRoot = path.resolve(packageRoot, "..", "widget");

/**
 * Wallet code reads Node's `Buffer` as a global (Solana, Ledger Live), and
 * TON's cell codec reaches `crypto` and `stream`, as in the old package
 * (`tests/app/wallet-families.browser.test.ts`). Every config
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

/** What every Vite and Vitest config of the package shares. */
export const baseConfig = {
  root: packageRoot,
  // The version `defineYieldWidget()` compares with another definition's.
  define: { __YIELD_WIDGET_VERSION__: JSON.stringify(packageManifest.version) },
  server: { fs: { allow: [packageRoot] } },
} satisfies UserConfig;
