import { describe, expect, it } from "vitest";

import { findTestLedgerProblems } from "../../scripts/ledgers/test-ledger.ts";

const ledger = (
  rows: ReadonlyArray<string>,
  newJourneys?: ReadonlyArray<string>
) =>
  [
    "# Test ledger",
    "",
    "Intro text with a | pipe.",
    "",
    "| Old test file | Status | journeys-next |",
    "| --- | --- | --- |",
    ...rows,
    "",
    ...(newJourneys === undefined
      ? []
      : [
          "## New journeys",
          "",
          "| New journey | journeys-next |",
          "| --- | --- |",
          ...newJourneys,
          "",
        ]),
  ].join("\n");

describe("findTestLedgerProblems", () => {
  it("accepts one row per old test file in any known status", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | pending | |",
          "| `tests/b.test.ts` | ported → `tests/b.test.ts` | |",
          "| `tests/c.dom.test.tsx` | replaced by → `tests/c.test.ts`, `tests/d.browser.test.ts` | |",
          "| `tests/e.test.ts` | dropped: covered by the Case test | |",
          "| `tests/f.browser.test.tsx` | ported → `tests/journeys/f.browser.test.ts` | pending |",
          "| `tests/g.browser.test.tsx` | ported → `tests/journeys/g.browser.test.ts` (journeys only) | passes |",
        ]),
        testFiles: [
          "tests/a.test.ts",
          "tests/b.test.ts",
          "tests/c.dom.test.tsx",
          "tests/e.test.ts",
          "tests/f.browser.test.tsx",
          "tests/g.browser.test.tsx",
        ],
        journeyFiles: [
          "tests/journeys/f.browser.test.ts",
          "tests/journeys/g.browser.test.ts",
        ],
      })
    ).toEqual([]);
  });

  it("reports an old test file without a row", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger(["| `tests/a.test.ts` | pending | |"]),
        testFiles: ["tests/a.test.ts", "tests/b.test.ts"],
        journeyFiles: [],
      })
    ).toEqual(["tests/b.test.ts: old test file has no row"]);
  });

  it("reports a row whose old test file is gone", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | pending | |",
          "| `tests/gone.test.ts` | pending | |",
        ]),
        testFiles: ["tests/a.test.ts"],
        journeyFiles: [],
      })
    ).toEqual(["tests/gone.test.ts: row names no old test file"]);
  });

  it("reports duplicate rows and unknown statuses", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | pending | |",
          "| `tests/a.test.ts` | pending | |",
          "| `tests/b.test.ts` | done | |",
          "| `tests/c.test.ts` | dropped: | |",
          "| `tests/d.test.ts` | ported → | |",
        ]),
        testFiles: [
          "tests/a.test.ts",
          "tests/b.test.ts",
          "tests/c.test.ts",
          "tests/d.test.ts",
        ],
        journeyFiles: [],
      })
    ).toEqual([
      "tests/a.test.ts: more than one row",
      "tests/b.test.ts: unknown status `done`",
      "tests/c.test.ts: unknown status `dropped:`",
      "tests/d.test.ts: unknown status `ported →`",
    ]);
  });

  it("tracks journeys-next only for files ported into tests/journeys", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.browser.test.tsx` | ported → `tests/journeys/a.browser.test.ts` | |",
          "| `tests/b.browser.test.tsx` | ported → `tests/journeys/b.browser.test.ts` | done |",
          "| `tests/c.test.ts` | pending | pending |",
        ]),
        testFiles: [
          "tests/a.browser.test.tsx",
          "tests/b.browser.test.tsx",
          "tests/c.test.ts",
        ],
        journeyFiles: [
          "tests/journeys/a.browser.test.ts",
          "tests/journeys/b.browser.test.ts",
        ],
      })
    ).toEqual([
      "tests/a.browser.test.tsx: a journey needs its journeys-next state (`pending` or `passes`)",
      "tests/b.browser.test.tsx: a journey needs its journeys-next state (`pending` or `passes`)",
      "tests/c.test.ts: only a journey (ported → `tests/journeys/…`) has a journeys-next state",
    ]);
  });

  it("reports a ledger without the table", () => {
    expect(
      findTestLedgerProblems({
        ledger: "# Test ledger\n",
        testFiles: ["tests/a.test.ts"],
        journeyFiles: [],
      })
    ).toEqual([
      "TEST-LEDGER.md has no `| Old test file | Status | journeys-next |` table",
      "tests/a.test.ts: old test file has no row",
    ]);
  });
  it("lists new journeys with their journeys-next state", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger(
          [
            "| `tests/a.browser.test.tsx` | ported → `tests/journeys/a.browser.test.ts` | pending |",
          ],
          [
            "| `tests/journeys/new.browser.test.ts` | pending |",
            "| `tests/journeys/area/done.browser.test.ts` | passes |",
          ]
        ),
        testFiles: ["tests/a.browser.test.tsx"],
        journeyFiles: [
          "tests/journeys/a.browser.test.ts",
          "tests/journeys/new.browser.test.ts",
          "tests/journeys/area/done.browser.test.ts",
        ],
      })
    ).toEqual([]);
  });

  it("reports a journey file with no row, and new journey rows that disagree", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger(
          [],
          [
            "| `tests/journeys/gone.browser.test.ts` | pending |",
            "| `tests/journeys/b.browser.test.ts` | done |",
            "| `tests/journeys/c.browser.test.ts` | pending |",
            "| `tests/journeys/c.browser.test.ts` | pending |",
          ]
        ),
        testFiles: [],
        journeyFiles: [
          "tests/journeys/a.browser.test.ts",
          "tests/journeys/b.browser.test.ts",
          "tests/journeys/c.browser.test.ts",
        ],
      })
    ).toEqual([
      "tests/journeys/gone.browser.test.ts: row names no journey file",
      "tests/journeys/b.browser.test.ts: a journey needs its journeys-next state (`pending` or `passes`)",
      "tests/journeys/c.browser.test.ts: more than one row",
      "tests/journeys/a.browser.test.ts: journey has no row (ported or new)",
    ]);
  });

  it("lets a test of a module widget-next reads through #legacy move at cutover", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | moves at cutover → `#legacy/domain/a.ts` | |",
          "| `tests/b.test.ts` | moves at cutover → `#legacy/domain/b.ts` | |",
          "| `tests/c.test.ts` | moves at cutover → `domain/a.ts` | |",
          "| `tests/d.test.ts` | moves at cutover → `#legacy/domain/a.ts` | passes |",
        ]),
        testFiles: [
          "tests/a.test.ts",
          "tests/b.test.ts",
          "tests/c.test.ts",
          "tests/d.test.ts",
        ],
        journeyFiles: [],
        legacyModules: new Set(["domain/a.ts"]),
      })
    ).toEqual([
      "tests/b.test.ts: widget-next's src does not read `domain/b.ts` through #legacy",
      "tests/c.test.ts: unknown status `moves at cutover → `domain/a.ts``",
      "tests/d.test.ts: only a journey (ported → `tests/journeys/…`) has a journeys-next state",
    ]);
  });

  it("reads no module through #legacy unless told", () => {
    expect(
      findTestLedgerProblems({
        ledger: ledger([
          "| `tests/a.test.ts` | moves at cutover → `#legacy/domain/a.ts` | |",
        ]),
        testFiles: ["tests/a.test.ts"],
        journeyFiles: [],
      })
    ).toEqual([
      "tests/a.test.ts: widget-next's src does not read `domain/a.ts` through #legacy",
    ]);
  });
});
