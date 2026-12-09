/**
 * Reads `TEST-LEDGER.md`: one row per old test file (`packages/widget/tests`,
 * relative to `packages/widget`) with its status (spec §9):
 *
 * - `pending`
 * - `ported → <file>`
 * - `replaced by → <files>`
 * - `dropped: <reason>`
 *
 * Used by `check-test-ledger.ts`.
 */

const tableHeader = /^\|\s*Old test file\s*\|\s*Status\s*\|\s*$/u;
const separatorRow = /^\|\s*-+\s*\|\s*-+\s*\|\s*$/u;
const row = /^\|\s*`([^`]+)`\s*\|\s*(.*?)\s*\|\s*$/u;
const status = /^(?:pending|ported → \S.*|replaced by → \S.*|dropped: \S.*)$/u;

type LedgerRow = Readonly<{ file: string; status: string }>;

/** The table's rows, or `null` when the ledger has no table. */
const parseRows = (ledger: string): ReadonlyArray<LedgerRow> | null => {
  const lines = ledger.split("\n");
  const header = lines.findIndex((line) => tableHeader.test(line));
  if (header === -1 || !separatorRow.test(lines[header + 1] ?? "")) {
    return null;
  }
  const rows: Array<LedgerRow> = [];
  for (const line of lines.slice(header + 2)) {
    const match = row.exec(line);
    if (match === null) break;
    rows.push({ file: match[1] ?? "", status: match[2] ?? "" });
  }
  return rows;
};

/**
 * Every way the ledger disagrees with the old package's test files: a file
 * without a row, a row naming no file, a duplicate row or an unknown status.
 */
export const findTestLedgerProblems = ({
  ledger,
  testFiles,
}: Readonly<{
  ledger: string;
  testFiles: ReadonlyArray<string>;
}>): ReadonlyArray<string> => {
  const rows = parseRows(ledger);
  const problems: Array<string> = [];
  if (rows === null) {
    problems.push("TEST-LEDGER.md has no `| Old test file | Status |` table");
  }
  const existing = new Set(testFiles);
  const seen = new Set<string>();
  for (const { file, status: value } of rows ?? []) {
    if (seen.has(file)) {
      problems.push(`${file}: more than one row`);
      continue;
    }
    seen.add(file);
    if (!existing.has(file))
      problems.push(`${file}: row names no old test file`);
    if (!status.test(value))
      problems.push(`${file}: unknown status \`${value}\``);
  }
  for (const file of testFiles) {
    if (!seen.has(file)) problems.push(`${file}: old test file has no row`);
  }
  return problems;
};
