import path from "node:path";

import type { UserConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

import packageManifest from "../package.json" with { type: "json" };

export const packageRoot = path.resolve(import.meta.dirname, "..");

/**
 * Wallet code reads Node's `Buffer` as a global (Solana, Ledger Live), and
 * TON's cell codec reaches `crypto` and `stream`
 * (`tests/app/wallet-families.browser.test.ts`). Every config that compiles
 * the package lists it.
 */
export const nodePolyfillsPlugin = () =>
  nodePolyfills({ include: ["buffer", "crypto", "stream"] });

/** The polyfills' shims: discovering one mid-run reloads a test page. */
export const nodePolyfillShims = [
  "vite-plugin-node-polyfills/shims/buffer",
  "vite-plugin-node-polyfills/shims/global",
  "vite-plugin-node-polyfills/shims/process",
];

// A path from the chunk that references an asset to the asset.
const chunkRelativePath = (filename: string, hostId: string) => {
  const relative = path.posix.relative(path.posix.dirname(hostId), filename);
  return relative.startsWith("../") ? relative : `./${relative}`;
};

// Emits `new URL("./assets/…", import.meta.url)`, the form webpack, Turbopack
// and Vite hosts detect and copy into their own output. It resolves against
// the chunk, so it stays correct wherever the host serves `dist`. Worker sites
// wrap it once more; `hostBundlerOutputPlugin` collapses those.
export const chunkRelativeAssetUrls: NonNullable<UserConfig["experimental"]> = {
  renderBuiltUrl: (filename, { hostId, hostType }) =>
    hostType === "js"
      ? {
          runtime: `new URL(${JSON.stringify(chunkRelativePath(filename, hostId))}, import.meta.url).href`,
        }
      : undefined,
};

/** What every Vite and Vitest config of the package shares. */
export const baseConfig = {
  root: packageRoot,
  // The version `defineYieldWidget()` compares with another definition's.
  define: { __YIELD_WIDGET_VERSION__: JSON.stringify(packageManifest.version) },
  server: { fs: { allow: [packageRoot] } },
} satisfies UserConfig;
