import path from "node:path";

import { defineConfig, mergeConfig, type Rolldown } from "vite";

import { hostBundlerOutputPlugin } from "./host-bundler-output.ts";
import { optionalPeerDependenciesPlugin } from "./optional-peer-dependencies.ts";
import { splitStylexCssPlugin } from "./split-css.ts";
import { stylexPlugin } from "./stylex.ts";
import {
  baseConfig,
  chunkRelativeAssetUrls,
  nodePolyfillsPlugin,
  packageRoot,
} from "./vite.config.base.ts";

/**
 * The package build (spec §8): one minified ESM build with every dependency
 * bundled and two entries, the side-effect-free root (`dist/index.js`) and
 * `/define` (`dist/yield-widget.js`, also the CDN file), with their chunks in
 * `dist/chunks`. No stylesheet ships: the StyleX output is split into the
 * element's shadow sheet and page part and inlined (`split-css.ts`).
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
      rolldownOptions: {
        output: {
          minify: true,
          // Lazy chunks get their own directory, so `sideEffects` in
          // package.json can name them: AppKit's register its dialog's
          // elements on import, and a host drops them if the package calls
          // them side-effect-free. Naming the static chunks too would make
          // esbuild hosts keep the whole element for one imported constant.
          chunkFileNames: ({ isDynamicEntry }: Rolldown.PreRenderedChunk) =>
            isDynamicEntry
              ? "chunks/lazy/[name]-[hash].js"
              : "chunks/[name]-[hash].js",
        },
      },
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
