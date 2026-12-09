const htmlBody = /^html\s+body\s+/u;
const rootCompound = /\S:root\b/u;

/**
 * One compiled selector as the element's shadow root needs it (spec §6), or
 * `undefined` when nothing in a shadow tree can match it:
 *
 * - `:root` becomes `:host`, so the token defaults sit on the element and
 *   reach slotted content too;
 * - a compound on `:root` (a `createTheme` class on the document root,
 *   `.x.y:root`) is dropped, since the theme class alone matches the theme
 *   root;
 * - an `html body` prefix (the reset) is dropped.
 *
 * The package build (`split-css.ts`) and the dev and test runtime
 * (`dev-shadow-styles.ts`) both read StyleX's output through it.
 */
export const shadowSelector = (selector: string): string | undefined => {
  const unprefixed = selector.trim().replace(htmlBody, "");
  if (unprefixed === ":root") return ":host";
  return rootCompound.test(unprefixed) ? undefined : unprefixed;
};
