/**
 * The element's shadow sheet in dev and tests, where nothing splits a built
 * stylesheet (spec §6): StyleX's runtime injection and the Design System's
 * CSS files (`src/ui/**\/*.css`) arrive here as modules evaluate, and every
 * document's shadow sheet is kept equal to them, mapped as the build maps
 * them (`shadowSelector`). `src/app/element/stylesheets.ts` adopts that sheet
 * when it finds this module's registry on `globalThis`.
 *
 * StyleX's own injection still writes every rule to the page document, which
 * keeps the `@property` and `@font-face` rules a shadow tree ignores in
 * effect there, as the built page part does.
 *
 * `stylexPlugin("runtime")` (`stylex.ts`) makes compiled modules import it
 * in place of `@stylexjs/stylex/lib/stylex-inject`.
 */
import stylexInject from "@stylexjs/stylex/lib/stylex-inject";

import { shadowSelector } from "./shadow-selectors.ts";

/** Where `stylesheets.ts` finds the registry; keep the two in step. */
const registryKey = Symbol.for("@stakekit/widget-next/dev-shadow-styles");

/** Splits a selector list at its top-level commas. */
const selectorList = (text: string): ReadonlyArray<string> => {
  const selectors: Array<string> = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === "(" || character === "[") depth++;
    else if (character === ")" || character === "]") depth--;
    else if (character === "," && depth === 0) {
      selectors.push(text.slice(start, index));
      start = index + 1;
    }
  }
  selectors.push(text.slice(start));
  return selectors;
};

const isStyleRule = (rule: CSSRule): rule is CSSStyleRule =>
  "selectorText" in rule && "style" in rule;

const isGroupingRule = (rule: CSSRule): rule is CSSGroupingRule =>
  "cssRules" in rule && !("selectorText" in rule) && !("name" in rule);

/** A rule's text with its selectors mapped; `""` for what the shadow drops. */
const shadowRuleText = (rule: CSSRule): string => {
  if (isStyleRule(rule)) {
    const selectors = selectorList(rule.selectorText).flatMap(
      (selector) => shadowSelector(selector) ?? []
    );
    return selectors.length === 0
      ? ""
      : `${selectors.join(", ")} { ${rule.style.cssText} }`;
  }
  // A shadow tree ignores these; they stay in the page document.
  if (/^@(?:property|font-face)\b/u.test(rule.cssText)) return "";
  if (isGroupingRule(rule)) {
    const header = rule.cssText.slice(0, rule.cssText.indexOf("{"));
    return `${header}{ ${rulesText(rule.cssRules)} }`;
  }
  return rule.cssText;
};

const rulesText = (rules: CSSRuleList): string =>
  Array.from(rules, shadowRuleText)
    .filter((text) => text !== "")
    .join("\n");

const hasDocument = typeof document !== "undefined";

/** The Design System's CSS files, by module id, in import order. */
const cssFiles = new Map<string, string>();
const sheets = new Map<Document, CSSStyleSheet>();
let scheduled = false;

const shadowText = (): string => {
  const parsed = Array.from(cssFiles.values(), (css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return rulesText(sheet.cssRules);
  });
  const injected =
    document.querySelector<HTMLStyleElement>("style[data-stylex]")?.sheet;
  return [...parsed, injected ? rulesText(injected.cssRules) : ""].join("\n");
};

const refresh = () => {
  scheduled = false;
  const text = shadowText();
  for (const sheet of sheets.values()) sheet.replaceSync(text);
};

/** Mirrors the rules once the modules evaluating now have injected theirs. */
const schedule = () => {
  if (!hasDocument || scheduled) return;
  scheduled = true;
  queueMicrotask(refresh);
};

const registry = {
  /** The shadow sheet for `target`, kept in step with every later rule. */
  sheetFor: (target: Document): CSSStyleSheet => {
    const existing = sheets.get(target);
    if (existing) return existing;
    const view = target.defaultView ?? globalThis;
    const sheet = new view.CSSStyleSheet();
    sheet.replaceSync(shadowText());
    sheets.set(target, sheet);
    return sheet;
  },
};

if (hasDocument) Reflect.set(globalThis, registryKey, registry);

/**
 * The mirrored shadow sheet for `target`, for a dev page that mounts parts
 * in its own shadow roots, such as the playground's gallery; the element
 * reads it through `stylesheets.ts`.
 */
export const { sheetFor: devShadowSheet } = registry;

/** Registers one of the Design System's CSS files. */
export const addShadowCss = (id: string, css: string): void => {
  cssFiles.set(id, css);
  schedule();
};

/** StyleX's runtime injection, mirrored into the shadow sheets. */
export default function inject(
  ...args: Parameters<typeof stylexInject>
): string {
  const className = stylexInject(...args);
  schedule();
  return className;
}
