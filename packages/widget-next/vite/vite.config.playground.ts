import path from "node:path";

import { DevToolsVite } from "@effect/ui-devtools/node";
import { defineConfig, mergeConfig } from "vite";

import { stylexPlugin } from "./stylex.ts";
import {
  baseConfig,
  legacyPackageRoot,
  nodePolyfillsPlugin,
  packageRoot,
} from "./vite.config.base.ts";

/**
 * The playground (`index.html`, `playground/`): `pnpm dev` serves it, and
 * `build:website` builds it into `dist/website`, the page preview
 * deployments serve, with the Ledger Live manifests in `ledger-manifest/`.
 *
 * - Dev: the widget compiles from source, and Effect UI's DevTools (overlay,
 *   and the MCP server at `http://127.0.0.1:4774/mcp`) attach to every root,
 *   `?devtools` included.
 * - Website: the page loads the package build's `/define` entry
 *   (`dist/yield-widget.js`, so `build:package` runs first), so the widget
 *   ships with its shadow-root stylesheet as hosts get it.
 *
 * API settings come from the old package's `.env` files, as for the
 * journeys; `VITE_API_KEY` is the default API key.
 */
export default defineConfig(({ command }) =>
  mergeConfig(baseConfig, {
    envDir: legacyPackageRoot,
    publicDir: path.join(packageRoot, "playground/public"),
    plugins: [
      nodePolyfillsPlugin(),
      ...stylexPlugin("runtime"),
      DevToolsVite.plugin(),
    ],
    resolve: {
      alias:
        command === "build"
          ? [
              {
                find: /^\.\.\/src\/define\.ts$/,
                replacement: path.join(packageRoot, "dist/yield-widget.js"),
              },
            ]
          : [],
    },
    optimizeDeps: {
      entries: ["playground/main.ts"],
      include: ["@stylexjs/stylex/lib/stylex-inject"],
    },
    server: { port: 5174, strictPort: true },
    preview: { port: 5174, strictPort: true },
    build: {
      outDir: path.join(packageRoot, "dist/website"),
      emptyOutDir: true,
      // QA reads the wallet and event logs in the console.
      sourcemap: true,
    },
  })
);
