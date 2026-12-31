/**
 * Fails when the built element would render unstyled (spec §6): the shadow
 * sheet and the page part are inlined into the code the `/define` entry
 * loads (`vite/split-css.ts`), so this reads them there.
 *
 * - no marker is left, so both parts were inlined;
 * - the shadow part holds StyleX rules and the token defaults on `:host`;
 * - no stylesheet ships.
 *
 * Run via `pnpm check:stylex-css` after `build:package`; part of `build`.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { entryLoadFiles, readManifest } from "../bundle-size/entry-load.ts";
import { packageRoot } from "../paths.ts";
import { countStyleXRules } from "./stylex-rules.ts";

const dist = join(packageRoot, "dist");
const read = (file: string) => readFile(join(dist, file), "utf8");
const manifest = await readManifest(read);
const code = (
  await Promise.all([...entryLoadFiles(manifest, "src/define.ts")].map(read))
).join("\n");
const failures: Array<string> = [];

if (code.includes("__SK_SHADOW_CSS__") || code.includes("__SK_PAGE_CSS__")) {
  failures.push(
    "A stylesheet marker is left: the split StyleX CSS was not inlined."
  );
}
const rules = countStyleXRules(code);
if (rules === 0) failures.push("The /define code holds no StyleX rules.");
if (!code.includes(":host")) {
  failures.push("The shadow sheet sets no token defaults on :host.");
}
const stylesheets = (await readdir(dist, { recursive: true })).filter((file) =>
  file.endsWith(".css")
);
if (stylesheets.length > 0) {
  failures.push(`Stylesheets ship: ${stylesheets.join(", ")}.`);
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    `${String(rules)} StyleX rules in the /define code's shadow sheet.`
  );
}
