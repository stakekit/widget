import { describe, expect, it } from "vitest";

import { findTestLedgerProblems } from "../../scripts/ledgers/test-ledger.ts";

const ledger = (rows: ReadonlyArray<string>) =>
  [
    "# Test ledger",
    "",
    "Intro text with a | pipe.",
    "",
    "| Old test file | Status |",
    "| --- | --- |",
    ...rows,
    "",
  ].join("\n");

describe("findTestLedgerProblems", () => {
  it("accepts one row per old test file in any known status", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | pending |",
          "| `tests/b.test.ts` | ported → `tests/b.test.ts` |",
          "| `tests/c.dom.test.tsx` | replaced by → `tests/c.test.ts`, `tests/d.browser.test.ts` |",
          "| `tests/e.test.ts` | dropped: covered by the Case test |",
        ]),
        testFiles: [
          "tests/a.test.ts",
          "tests/b.test.ts",
          "tests/c.dom.test.tsx",
          "tests/e.test.ts",
        ],
      })
    ).toEqual([]);
  });

  it("reports an old test file without a row", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger(["| `tests/a.test.ts` | pending |"]),
        testFiles: ["tests/a.test.ts", "tests/b.test.ts"],
      })
    ).toEqual(["tests/b.test.ts: old test file has no row"]);
  });

  it("reports a row whose old test file is gone", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | pending |",
          "| `tests/gone.test.ts` | pending |",
        ]),
        testFiles: ["tests/a.test.ts"],
      })
    ).toEqual(["tests/gone.test.ts: row names no old test file"]);
  });

  it("reports duplicate rows and unknown statuses", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | pending |",
          "| `tests/a.test.ts` | pending |",
          "| `tests/b.test.ts` | done |",
          "| `tests/c.test.ts` | dropped: |",
          "| `tests/d.test.ts` | ported → |",
        ]),
        testFiles: [
          "tests/a.test.ts",
          "tests/b.test.ts",
          "tests/c.test.ts",
          "tests/d.test.ts",
        ],
      })
    ).toEqual([
      "tests/a.test.ts: more than one row",
      "tests/b.test.ts: unknown status `done`",
      "tests/c.test.ts: unknown status `dropped:`",
      "tests/d.test.ts: unknown status `ported →`",
    ]);
  });

  it("reports a ledger without the table", () => {
    expect(
      findTestLedgerProblems({
        ledger: "# Test ledger\n",
        testFiles: ["tests/a.test.ts"],
      })
    ).toEqual([
      "TEST-LEDGER.md has no `| Old test file | Status |` table",
      "tests/a.test.ts: old test file has no row",
    ]);
  });
});
