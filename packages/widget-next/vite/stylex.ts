import stylex from "@stylexjs/unplugin";
import type { Plugin } from "vite";

import { packageRoot } from "./vite.config.base.ts";

/**
 * How compiled StyleX rules reach the page.
 *
 * - `build`: the library build collects every rule into one stylesheet, which
 *   `splitStylexCss` (`split-css.ts`) turns into the element's shadow-root
 *   sheet and page part.
 * - `runtime`: every module inserts its own rules into the document when it
 *   is evaluated. Tests use it; rules in the document do not reach a shadow
 *   root, so a test that reads the widget's styles runs against `dist`.
 */
type StyleXInjection = "build" | "runtime";

/**
 * Compiles StyleX with the old package's options (`packages/widget/vite/stylex.ts`):
 * the `sk` class prefix keeps the widget's atomic classes apart from a StyleX
 * host's, and CSS layers stay off, since a layered rule would lose to any
 * unlayered rule in the shadow root.
 */
export const stylexPlugin = (injection: StyleXInjection): Plugin => {
  const compiler: Plugin = stylex.vite({
    classNamePrefix: "sk",
    useCSSLayers: false,
    // Hashes of variables and themes derive from file paths relative to this
    // root, so every build and test project names them alike.
    unstable_moduleResolution: { type: "commonJS", rootDir: packageRoot },
    ...(injection === "runtime" && {
      runtimeInjection: true,
      // No HTML shell to inject the dev stylesheet into.
      devMode: "css-only" as const,
    }),
  });
  if (injection === "build") return compiler;

  // In tests the dev CSS endpoint is unused, and its update poll, which only
  // stops when an HTTP server closes, kept test runs from exiting.
  const { configureServer: _devCssEndpoint, ...testCompiler } = compiler;
  return testCompiler;
};
