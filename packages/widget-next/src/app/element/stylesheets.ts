import { Option, Schema } from "effect";

/**
 * The split StyleX output (spec §6). The package build replaces these two
 * literals once StyleX has written its CSS (`vite/split-css.ts`); in tests and
 * dev they stay markers, and the shadow sheet comes from the dev mirror.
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

/**
 * Dev servers and tests inject StyleX's rules at runtime: the mirror in
 * `vite/dev-shadow-styles.ts` keeps one shadow sheet per document equal to
 * them, registered under this key.
 */
type DevShadowStyles = Readonly<{
  sheetFor: (document: Document) => CSSStyleSheet;
}>;

const isDevShadowStyles = (value: unknown): value is DevShadowStyles =>
  typeof value === "object" && value !== null && "sheetFor" in value;

const devShadowStyles = (): DevShadowStyles | undefined => {
  if (!import.meta.env.DEV) return undefined;
  const registry: unknown = Reflect.get(
    globalThis,
    Symbol.for("@stakekit/widget-next/dev-shadow-styles")
  );
  return isDevShadowStyles(registry) ? registry : undefined;
};

/** The shadow part: one constructable sheet per document, shared by its roots. */
export const shadowSheet = (document: Document): CSSStyleSheet => {
  const existing = sheets.get(document);
  if (existing) return existing;
  const dev = devShadowStyles();
  const view = document.defaultView ?? globalThis;
  const sheet = dev?.sheetFor(document) ?? new view.CSSStyleSheet();
  if (dev === undefined) sheet.replaceSync(shadowCss);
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
