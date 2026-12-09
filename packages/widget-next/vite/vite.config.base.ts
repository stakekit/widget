import path from "node:path";

import type { UserConfig } from "vite";

export const packageRoot = path.resolve(import.meta.dirname, "..");

/** The old package, read through `#legacy/*` until cutover. */
const legacyPackageRoot = path.resolve(packageRoot, "..", "widget");

/**
 * What every Vite and Vitest config of the package shares. `#legacy/<path>`
 * resolves to `packages/widget/src/<path>`, as the `paths` entry in
 * tsconfig.json does for type checking; dependency-cruiser limits it to the
 * old domain, services, generated and shared layers.
 */
export const baseConfig = {
  root: packageRoot,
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
