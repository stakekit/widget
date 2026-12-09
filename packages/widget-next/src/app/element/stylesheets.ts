import { Option, Schema } from "effect";

/**
 * The split StyleX output (spec §6). The package build replaces these two
 * literals once StyleX has written its CSS (`vite/split-css.ts`); in tests and
 * dev they stay markers, and StyleX inserts its rules into the document
 * instead.
 */
const shadowCss = "__SK_SHADOW_CSS__";
const pageCssJson = "__SK_PAGE_CSS__";

const PageCss = Schema.Struct({
  properties: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      syntax: Schema.String,
      inherits: Schema.Boolean,
      initialValue: Schema.optionalKey(Schema.String),
    })
  ),
  fontFaces: Schema.String,
});

const decodePageCss = Schema.decodeUnknownOption(
  Schema.fromJsonString(PageCss)
);

const sheets = new WeakMap<Document, CSSStyleSheet>();
const pages = new WeakSet<Document>();

/** The shadow part: one constructable sheet per document, shared by its roots. */
export const shadowSheet = (document: Document): CSSStyleSheet => {
  const existing = sheets.get(document);
  if (existing) return existing;
  const view = document.defaultView ?? globalThis;
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(shadowCss);
  sheets.set(document, sheet);
  return sheet;
};

/**
 * The page part, once per document: `@property` registrations, which a
 * shadow tree ignores, so a dynamic style's custom property does not inherit;
 * and any `@font-face`, as a document sheet.
 */
export const installPageCss = (document: Document): void => {
  if (pages.has(document)) return;
  pages.add(document);
  const page = decodePageCss(pageCssJson);
  if (Option.isNone(page)) return;
  const view = document.defaultView ?? globalThis;
  for (const property of page.value.properties) {
    try {
      view.CSS.registerProperty(property);
    } catch {
      // Registered already, by another copy of the widget or by the page.
    }
  }
  if (page.value.fontFaces !== "") {
    const sheet = new view.CSSStyleSheet();
    sheet.replaceSync(page.value.fontFaces);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }
};
