/**
 * Reads `TEST-LEDGER.md`: one row per old test file (`packages/widget/tests`,
 * relative to `packages/widget`) with its status (spec §9):
 *
 * - `pending`
 * - `ported → <file>`
 * - `replaced by → <files>`
 * - `dropped: <reason>`
 * - `moves at cutover → \`#legacy/<module>\``: tests an old module that
 *   widget-next's `src` reads unchanged through `#legacy/*` (directly or
 *   through another such module); it moves with that module at cutover
 *
 * and, for a journey (ported into `tests/journeys`), whether it passes on
 * `journeys-next`: `pending` or `passes`. A second table lists the journeys
 * written in `widget-next` with no old test file behind them, with the same
 * `journeys-next` state; every journey file needs a row in one of the two.
 *
 * Used by `check-test-ledger.ts`.
 */

const tableHeader =
  /^\|\s*Old test file\s*\|\s*Status\s*\|\s*journeys-next\s*\|\s*$/u;
const separatorRow = /^\|\s*-+\s*\|\s*-+\s*\|\s*-+\s*\|\s*$/u;
const row = /^\|\s*`([^`]+)`\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*$/u;
const status =
  /^(?:pending|ported → \S.*|replaced by → \S.*|dropped: \S.*|moves at cutover → `#legacy\/[^`]+`)$/u;
const movesAtCutover = /^moves at cutover → `#legacy\/([^`]+)`$/u;
const journey = /^ported → `tests\/journeys\//u;
const portedJourney = /^ported → `(tests\/journeys\/[^`]+)`/u;
const journeyState = /^(?:pending|passes)$/u;
const newJourneyHeader = /^\|\s*New journey\s*\|\s*journeys-next\s*\|\s*$/u;
const newJourneySeparator = /^\|\s*-+\s*\|\s*-+\s*\|\s*$/u;
const newJourneyRow = /^\|\s*`([^`]+)`\s*\|\s*(.*?)\s*\|\s*$/u;

type LedgerRow = Readonly<{ file: string; status: string; next: string }>;

/**
 * The cells of the table under `header`, one array per row, or `null` when
 * the ledger has no such table.
 */
const parseTable = (
  ledger: string,
  header: RegExp,
  separator: RegExp,
  rowPattern: RegExp
): ReadonlyArray<ReadonlyArray<string>> | null => {
  const lines = ledger.split("\n");
  const start = lines.findIndex((line) => header.test(line));
  if (start === -1 || !separator.test(lines[start + 1] ?? "")) return null;
  const rows: Array<ReadonlyArray<string>> = [];
  for (const line of lines.slice(start + 2)) {
    const match = rowPattern.exec(line);
    if (match === null) break;
    rows.push(match.slice(1).map((cell) => cell ?? ""));
  }
  return rows;
};

/**
 * Every way the ledger disagrees with the old package's test files: a file
 * without a row, a row naming no file, a duplicate row, an unknown status,
 * or a journeys-next state on a row that is not a journey, or missing on one
 * that is.
 */
export const findTestLedgerProblems = ({
  ledger,
  testFiles,
  journeyFiles,
  legacyModules = new Set(),
}: Readonly<{
  ledger: string;
  testFiles: ReadonlyArray<string>;
  /** `widget-next`'s journey files (`tests/journeys/**`). */
  journeyFiles: ReadonlyArray<string>;
  /**
   * The old modules widget-next's `src` reads through `#legacy/*`, directly
   * or through one another, relative to the old package's `src`.
   */
  legacyModules?: ReadonlySet<string>;
}>): ReadonlyArray<string> => {
  const rows = parseTable(ledger, tableHeader, separatorRow, row)?.map(
    ([file = "", status = "", next = ""]): LedgerRow => ({ file, status, next })
  );
  const problems: Array<string> = [];
  if (rows === undefined) {
    problems.push(
      "TEST-LEDGER.md has no `| Old test file | Status | journeys-next |` table"
    );
  }
  const existing = new Set(testFiles);
  const seen = new Set<string>();
  for (const { file, status: value, next } of rows ?? []) {
    if (seen.has(file)) {
      problems.push(`${file}: more than one row`);
      continue;
    }
    seen.add(file);
    if (!existing.has(file))
      problems.push(`${file}: row names no old test file`);
    const moved = movesAtCutover.exec(value)?.[1];
    if (!status.test(value)) {
      problems.push(`${file}: unknown status \`${value}\``);
    } else if (moved !== undefined && !legacyModules.has(moved)) {
      problems.push(
        `${file}: widget-next's src does not read \`${moved}\` through #legacy`
      );
    } else if (journey.test(value) && !journeyState.test(next)) {
      problems.push(
        `${file}: a journey needs its journeys-next state (\`pending\` or \`passes\`)`
      );
    } else if (!journey.test(value) && next !== "") {
      problems.push(
        `${file}: only a journey (ported → \`tests/journeys/…\`) has a journeys-next state`
      );
    }
  }
  for (const file of testFiles) {
    if (!seen.has(file)) problems.push(`${file}: old test file has no row`);
  }

  const journeys = new Set(journeyFiles);
  const listed = new Set(
    (rows ?? []).flatMap(({ status: value }) => {
      const target = portedJourney.exec(value)?.[1];
      return target === undefined ? [] : [target];
    })
  );
  const newRows =
    parseTable(ledger, newJourneyHeader, newJourneySeparator, newJourneyRow) ??
    [];
  for (const [file = "", next = ""] of newRows) {
    if (listed.has(file)) {
      problems.push(`${file}: more than one row`);
      continue;
    }
    listed.add(file);
    if (!journeys.has(file))
      problems.push(`${file}: row names no journey file`);
    if (!journeyState.test(next)) {
      problems.push(
        `${file}: a journey needs its journeys-next state (\`pending\` or \`passes\`)`
      );
    }
  }
  for (const file of journeyFiles) {
    if (!listed.has(file)) {
      problems.push(`${file}: journey has no row (ported or new)`);
    }
  }
  return problems;
};
