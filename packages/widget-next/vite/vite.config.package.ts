import path from "node:path";

import { defineConfig, mergeConfig } from "vite";

// The old package's build output fixes, until cutover moves them here: the
// wallet and Zama dependencies the root now bundles need them (issue 05).
import { hostBundlerOutputPlugin } from "../../widget/vite/host-bundler-output.ts";
import { optionalPeerDependenciesPlugin } from "../../widget/vite/optional-peer-dependencies.ts";
import { chunkRelativeAssetUrls } from "../../widget/vite/vite.config.base.ts";
import { splitStylexCssPlugin } from "./split-css.ts";
import { stylexPlugin } from "./stylex.ts";
import {
  baseConfig,
  nodePolyfillsPlugin,
  packageRoot,
} from "./vite.config.base.ts";

/**
 * The package build (spec §8): one minified ESM build with every dependency
 * bundled and two entries, the side-effect-free root (`dist/index.js`) and
 * `/define` (`dist/yield-widget.js`, also the CDN file, with its chunks beside
 * it). No stylesheet ships: the StyleX output is split into the element's
 * shadow sheet and page part and inlined (`split-css.ts`).
 */
export default defineConfig(
  mergeConfig(baseConfig, {
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    // Asset and worker URLs relative to the chunk that loads them
    // (`new URL("./…", import.meta.url)`), which host bundlers such as
    // Turbopack and webpack resolve and copy; an absolute `/assets/…` URL
    // breaks them (Zama's encrypt worker).
    experimental: chunkRelativeAssetUrls,
    plugins: [
      nodePolyfillsPlugin(),
      ...stylexPlugin("build"),
      splitStylexCssPlugin(),
      hostBundlerOutputPlugin(),
      optionalPeerDependenciesPlugin(),
    ],
    build: {
      outDir: "dist",
      emptyOutDir: true,
      copyPublicDir: false,
      // `.vite/manifest.json` for check:bundle-size; `files` in package.json
      // keeps it out of the published package.
      manifest: true,
      // Library builds keep whitespace unless the output minifies too.
      minify: true,
      rolldownOptions: { output: { minify: true } },
      sourcemap: false,
      reportCompressedSize: false,
      lib: {
        entry: {
          index: path.join(packageRoot, "src/index.ts"),
          "yield-widget": path.join(packageRoot, "src/define.ts"),
        },
        formats: ["es"],
      },
    },
  })
);
