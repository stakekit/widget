/**
 * Fails when `TEST-LEDGER.md` disagrees with the old package's test files:
 * every `packages/widget/tests` test file (which `main` merges keep current)
 * needs exactly one row with a known status, and every `widget-next` journey
 * a row (ported or new). A row that moves at cutover must name an old module
 * widget-next's `src` reads through `#legacy/*`, directly or through another
 * `#legacy` module.
 *
 * Run via `pnpm check-hygiene:test-ledger`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

import ts from "typescript";

import { legacyPackageRoot, packageRoot } from "../paths.ts";
import { findTestLedgerProblems } from "./test-ledger.ts";

const testFile = /\.test\.tsx?$/u;

/** The files under `root`'s `dir` matching `pattern`, relative to `root`, sorted. */
const filesIn = (root: string, dir: string, pattern = testFile) =>
  readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(root.length + 1)
        .split(sep)
        .join("/")
    )
    .sort();

const legacySource = join(legacyPackageRoot, "src");

const typeScript = /\.tsx?$/u;

/**
 * The module file at `path`: a TypeScript module may leave out its
 * extension or name its `.js`; any other file (JSON, an asset) is named as is.
 */
const resolveModule = (path: string): string | undefined => {
  const stem = path.replace(/\.js$/u, "");
  return [path, `${stem}.ts`, `${stem}.tsx`, join(stem, "index.ts")].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile()
  );
};

/** The modules `file` imports, as written. */
const importsOf = (file: string) =>
  ts
    .preProcessFile(readFileSync(file, "utf8"), true, true)
    .importedFiles.map(({ fileName }) => fileName);

/**
 * The old modules (relative to the old package's `src`) that widget-next's
 * `src` reads through `#legacy/*`, with every old module those import.
 */
const legacyModulesRead = (): ReadonlySet<string> => {
  const pending = filesIn(packageRoot, "src", typeScript).flatMap((file) =>
    importsOf(join(packageRoot, file)).flatMap((specifier) => {
      if (!specifier.startsWith("#legacy/")) return [];
      const resolved = resolveModule(
        join(legacySource, specifier.slice("#legacy/".length))
      );
      return resolved === undefined ? [] : [resolved];
    })
  );
  const read = new Set<string>();
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (read.has(file)) continue;
    read.add(file);
    if (!typeScript.test(file)) continue;
    for (const specifier of importsOf(file)) {
      if (!specifier.startsWith(".")) continue;
      const resolved = resolveModule(join(dirname(file), specifier));
      if (resolved?.startsWith(legacySource + sep)) pending.push(resolved);
    }
  }
  return new Set(
    [...read].map((file) => relative(legacySource, file).split(sep).join("/"))
  );
};

const problems = findTestLedgerProblems({
  ledger: readFileSync(join(packageRoot, "TEST-LEDGER.md"), "utf8"),
  testFiles: filesIn(legacyPackageRoot, "tests"),
  journeyFiles: filesIn(packageRoot, "tests/journeys"),
  legacyModules: legacyModulesRead(),
});

if (problems.length > 0) {
  process.stderr.write(
    `TEST-LEDGER.md needs one row per old test file (packages/widget/tests) and per journey:\n${problems
      .map((problem) => `  ${problem}`)
      .join("\n")}\n`
  );
  process.exitCode = 1;
}
