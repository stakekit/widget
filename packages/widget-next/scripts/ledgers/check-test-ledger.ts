/**
 * Fails when `TEST-LEDGER.md` disagrees with the old package's test files:
 * every `packages/widget/tests` test file (which `main` merges keep current)
 * needs exactly one row with a known status, and every `widget-next` journey
 * a row (ported or new).
 *
 * Run via `pnpm check-hygiene:test-ledger`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

import { legacyPackageRoot, packageRoot } from "../paths.ts";
import { findTestLedgerProblems } from "./test-ledger.ts";

const testFile = /\.test\.tsx?$/u;

/** The test files under `root`'s `dir`, relative to `root`, sorted. */
const testFilesIn = (root: string, dir: string) =>
  readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && testFile.test(entry.name))
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(root.length + 1)
        .split(sep)
        .join("/")
    )
    .sort();

const problems = findTestLedgerProblems({
  ledger: readFileSync(join(packageRoot, "TEST-LEDGER.md"), "utf8"),
  testFiles: testFilesIn(legacyPackageRoot, "tests"),
  journeyFiles: testFilesIn(packageRoot, "tests/journeys"),
});

if (problems.length > 0) {
  process.stderr.write(
    `TEST-LEDGER.md needs one row per old test file (packages/widget/tests) and per journey:\n${problems
      .map((problem) => `  ${problem}`)
      .join("\n")}\n`
  );
  process.exitCode = 1;
}
