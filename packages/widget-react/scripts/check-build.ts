/**
 * Checks the build: `dist/index.js` starts with the `"use client"` directive,
 * so React Server Components frameworks (Next.js) treat `<YieldWidget>` as a
 * client component, and imports only React and `@stakekit/widget`.
 */
import { readFile } from "node:fs/promises";

const output = await readFile(
  new URL("../dist/index.js", import.meta.url),
  "utf8"
);
if (!output.startsWith('"use client";')) {
  throw new Error('dist/index.js must start with "use client";');
}
const imports = [...output.matchAll(/from "([^"]+)"/gu)].map(
  ([, specifier]) => specifier
);
const unexpected = imports.filter(
  (specifier) =>
    !/^(?:react(?:\/jsx-runtime)?|@stakekit\/widget)$/u.test(specifier ?? "")
);
if (unexpected.length > 0) {
  throw new Error(`dist/index.js imports ${unexpected.join(", ")}`);
}
console.log('[widget-react] dist/index.js is a "use client" module');
