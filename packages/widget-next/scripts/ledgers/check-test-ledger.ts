/**
 * Fails when `TEST-LEDGER.md` disagrees with the old package's test files:
 * every `packages/widget/tests` test file (which `main` merges keep current)
 * needs exactly one row with a known status.
 *
 * Run via `pnpm check-hygiene:test-ledger`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

import { legacyPackageRoot, packageRoot } from "../paths.ts";
import { findTestLedgerProblems } from "./test-ledger.ts";

const testFile = /\.test\.tsx?$/u;

const testFiles = readdirSync(join(legacyPackageRoot, "tests"), {
  recursive: true,
  withFileTypes: true,
})
  .filter((entry) => entry.isFile() && testFile.test(entry.name))
  .map((entry) =>
    join(entry.parentPath, entry.name)
      .slice(legacyPackageRoot.length + 1)
      .split(sep)
      .join("/")
  )
  .sort();

const problems = findTestLedgerProblems({
  ledger: readFileSync(join(packageRoot, "TEST-LEDGER.md"), "utf8"),
  testFiles,
});

if (problems.length > 0) {
  process.stderr.write(
    `TEST-LEDGER.md needs one row per old test file (packages/widget/tests):\n${problems
      .map((problem) => `  ${problem}`)
      .join("\n")}\n`
  );
  process.exitCode = 1;
}
