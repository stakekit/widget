import fs from "node:fs";
import path from "node:path";

import postcss, { type AtRule } from "postcss";
import type { Plugin } from "vite";

/**
 * Where the element's stylesheets go in the built code: string literals in
 * `src/app/element/stylesheets.ts`, replaced once StyleX has written its CSS.
 */
export const shadowCssMarker = "__SK_SHADOW_CSS__";
export const pageCssMarker = "__SK_PAGE_CSS__";

type PageProperty = {
  readonly name: string;
  readonly syntax: string;
  readonly inherits: boolean;
  readonly initialValue?: string;
};

/** What a shadow tree ignores, so the element registers it on the page. */
export type PageCss = {
  readonly properties: ReadonlyArray<PageProperty>;
  readonly fontFaces: string;
};

const descriptor = (rule: AtRule, name: string) => {
  let value: string | undefined;
  rule.walkDecls(name, (declaration) => {
    value = declaration.value;
  });
  return value;
};

const htmlBody = /^html\s+body\s+/u;
const rootCompound = /\S:root\b/u;

/**
 * Splits compiled StyleX CSS into the two parts spec §6 names:
 *
 * - the shadow part: `:root` becomes `:host`, so the token defaults sit on the
 *   element and reach slotted content too; a compound on `:root` (a
 *   `createTheme` class on the document root, `.x.y:root`) is dropped, since
 *   the theme class alone matches the theme root; an `html body` prefix (the
 *   reset) is dropped;
 * - the page part: `@property` rules as `CSS.registerProperty` definitions
 *   and `@font-face` rules as text, which shadow trees ignore.
 */
export const splitCss = (
  css: string
): { readonly shadow: string; readonly page: PageCss } => {
  const root = postcss.parse(css);
  const properties: Array<PageProperty> = [];
  const fontFaces: Array<string> = [];
  root.walkAtRules((rule) => {
    if (rule.name === "property") {
      const syntax = descriptor(rule, "syntax")?.replace(/^["']|["']$/gu, "");
      const initialValue = descriptor(rule, "initial-value");
      properties.push({
        name: rule.params.trim(),
        syntax: syntax ?? "*",
        inherits: descriptor(rule, "inherits") === "true",
        ...(initialValue !== undefined && { initialValue }),
      });
      rule.remove();
    } else if (rule.name === "font-face") {
      fontFaces.push(rule.toString());
      rule.remove();
    }
  });
  root.walkRules((rule) => {
    const selectors = rule.selectors
      .map((selector) => selector.replace(htmlBody, ""))
      .flatMap((selector) => {
        if (selector.trim() === ":root") return [":host"];
        return rootCompound.test(selector) ? [] : [selector];
      });
    if (selectors.length === 0) rule.remove();
    else rule.selectors = [...new Set(selectors)];
  });
  return {
    shadow: root.toString(),
    page: { properties, fontFaces: fontFaces.join("\n") },
  };
};

const replaceMarker = (code: string, marker: string, literal: string) =>
  code.replace(new RegExp(`(["'\`])${marker}\\1`, "gu"), () => literal);

/**
 * Inlines the split StyleX output into the chunk that holds the markers and
 * removes the CSS files: no stylesheet ships (spec §6).
 *
 * It runs once the files are written. With no CSS import in the library,
 * StyleX writes its rules to `assets/stylex.css` in its own `writeBundle`,
 * after every `generateBundle`. The chunk keeps its hashed name, so a change
 * of CSS alone does not rename it.
 */
export const splitStylexCssPlugin = (): Plugin => ({
  name: "split-stylex-css",
  apply: "build",
  enforce: "post",
  writeBundle: {
    order: "post",
    sequential: true,
    handler(options, bundle) {
      const outDir = options.dir;
      if (outDir === undefined) {
        this.error("split-stylex-css needs a build with an output directory.");
      }
      const cssFiles = fs
        .readdirSync(outDir, { recursive: true, encoding: "utf8" })
        .filter((file) => file.endsWith(".css"))
        .map((file) => path.join(outDir, file));
      const css = cssFiles
        .map((file) => fs.readFileSync(file, "utf8"))
        .join("\n");
      for (const file of cssFiles) fs.rmSync(file);
      // StyleX's fallback stylesheet leaves `assets/` empty.
      const assets = path.join(outDir, "assets");
      if (fs.existsSync(assets) && fs.readdirSync(assets).length === 0) {
        fs.rmdirSync(assets);
      }
      const { shadow, page } = splitCss(css);
      const marked = Object.values(bundle).flatMap((output) =>
        output.type === "chunk" && output.code.includes(shadowCssMarker)
          ? [path.join(outDir, output.fileName)]
          : []
      );
      if (marked.length === 0) {
        this.error(
          `No chunk holds ${shadowCssMarker}; the element has no CSS.`
        );
      }
      for (const file of marked) {
        const code = fs.readFileSync(file, "utf8");
        fs.writeFileSync(
          file,
          replaceMarker(
            replaceMarker(code, shadowCssMarker, JSON.stringify(shadow)),
            pageCssMarker,
            JSON.stringify(JSON.stringify(page))
          )
        );
      }
    },
  },
});
