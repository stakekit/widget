import fs from "node:fs";
import path from "node:path";

import stylex from "@stylexjs/unplugin";
import type { Plugin } from "vite";

import { packageRoot } from "./vite.config.base.ts";

/**
 * How compiled StyleX rules reach the page.
 *
 * - `build`: the library build collects every rule into one stylesheet, which
 *   `splitStylexCssPlugin` (`split-css.ts`) turns into the element's
 *   shadow-root sheet and page part.
 * - `runtime`: every module injects its own rules when it is evaluated, for
 *   dev servers and tests. `dev-shadow-styles.ts` mirrors them, and the
 *   Design System's CSS files, into the element's shadow sheet, so a widget
 *   in dev or a test is styled as the built one is.
 */
type StyleXInjection = "build" | "runtime";

/** What compiled modules import to inject their rules at runtime. */
const devInjectId = "virtual:sk-dev-shadow-styles";
const devInjectFile = path.join(packageRoot, "vite/dev-shadow-styles.ts");
/**
 * A Design System CSS file, loaded as a registration with the mirror. The
 * id ends in `.js`, so Vite's CSS plugins leave the module alone.
 */
const shadowCssPrefix = "\0sk-shadow-css:";
const shadowCssSuffix = ".js";
const designSystemDir = path.join(packageRoot, "src/ui") + path.sep;

/**
 * Routes runtime injection through the shadow mirror, and loads the Design
 * System's CSS files (the reset) as registrations with it rather than as
 * page stylesheets, which no shadow root would see.
 */
const devShadowStylesPlugin = (): Plugin => ({
  name: "sk-dev-shadow-styles",
  enforce: "pre",
  async resolveId(source, importer) {
    if (source === devInjectId) return devInjectFile;
    if (!source.endsWith(".css") || importer === undefined) return null;
    const resolved = await this.resolve(source, importer, { skipSelf: true });
    return resolved?.id.startsWith(designSystemDir)
      ? `${shadowCssPrefix}${resolved.id}${shadowCssSuffix}`
      : null;
  },
  load(id) {
    if (!id.startsWith(shadowCssPrefix)) return null;
    const file = id.slice(shadowCssPrefix.length, -shadowCssSuffix.length);
    const css = fs.readFileSync(file, "utf8");
    return [
      `import { addShadowCss } from ${JSON.stringify(devInjectId)};`,
      `addShadowCss(${JSON.stringify(file)}, ${JSON.stringify(css)});`,
    ].join("\n");
  },
});

/**
 * Compiles StyleX with the old package's options (`packages/widget/vite/stylex.ts`):
 * the `sk` class prefix keeps the widget's atomic classes apart from a StyleX
 * host's, and CSS layers stay off, since a layered rule would lose to any
 * unlayered rule in the shadow root.
 */
export const stylexPlugin = (
  injection: StyleXInjection
): ReadonlyArray<Plugin> => {
  const compiler: Plugin = stylex.vite({
    classNamePrefix: "sk",
    useCSSLayers: false,
    // Hashes of variables and themes derive from file paths relative to this
    // root, so every build and test project names them alike.
    unstable_moduleResolution: { type: "commonJS", rootDir: packageRoot },
    ...(injection === "runtime" && {
      runtimeInjection: devInjectId,
      // No HTML shell to inject the dev stylesheet into.
      devMode: "css-only" as const,
    }),
  });
  if (injection === "build") return [compiler];

  // In tests the dev CSS endpoint is unused, and its update poll, which only
  // stops when an HTTP server closes, kept test runs from exiting.
  const { configureServer: _devCssEndpoint, ...testCompiler } = compiler;
  return [devShadowStylesPlugin(), testCompiler];
};
