/**
 * `perf:compare`'s numbers: medians, the spec §8 gates against absolute
 * budgets, the pass-to-pass difference, and `PERF.md`. Pure, so the gates are
 * tested without a browser.
 */

/** One measure's samples over a pass's runs, or why the widget has none. */
export type Samples =
  | { readonly _tag: "Measured"; readonly values: ReadonlyArray<number> }
  | { readonly _tag: "NotMeasurable"; readonly reason: string };

type Unit = "ms" | "ratio" | "count" | "bytes";

/** What `perf:compare` measures, in the order `PERF.md` lists them. */
export const measures = {
  earnReady: { title: "Earn ready", unit: "ms" },
  amountTyping: { title: "Amount typing, worst of 10 keystrokes", unit: "ms" },
  pickerOpen: { title: "500-token picker: open", unit: "ms" },
  pickerFilter: { title: "500-token picker: filter", unit: "ms" },
  mountRemoveHeapRatio: {
    title:
      "20 mount/remove cycles: heap after the last mount ÷ after the first",
    unit: "ratio",
  },
  mountRemoveDetachedRoots: {
    title: "20 mount/remove cycles: detached widget roots (worst run)",
    unit: "count",
  },
  stakeFlowsHeapGrowth: { title: "5 stake flows: heap growth", unit: "bytes" },
  earnToReview: { title: "Page transition: Earn → Review", unit: "ms" },
  frameSettle: { title: "Frame height: mount until settled", unit: "ms" },
} as const satisfies Record<string, { title: string; unit: Unit }>;

export type MeasureId = keyof typeof measures;

/** The widget's samples of one pass: every measure over the same runs. */
export type Pass = Readonly<Record<MeasureId, Samples>>;

/** The measures a gate holds to a budget; the rest are recorded only. */
type BudgetedMeasure = Exclude<MeasureId, "earnToReview" | "frameSettle">;

type Budget = {
  /** The figure's ceiling: a pass passes at or under it. */
  readonly max: number;
  /** The measured figure the budget was set from, and its margin. */
  readonly basis: string;
};

/**
 * Each measure's ceiling, set from this machine's latest figures (Apple M1
 * Max, 4× CPU throttling; the slower pass) with the margin `basis` states.
 * Loosening one needs the developer's sign-off in `PERF.md`.
 */
export const budgets: Readonly<Record<BudgetedMeasure, Budget>> = {
  earnReady: {
    max: 1300,
    basis: '1262 ms in run "after the removal leak fix"; 3% margin',
  },
  amountTyping: {
    max: 20,
    basis:
      'the old widget\'s 18–19 ms (run "after the removal leak fix") × 1.10, the gate before budgets; 18 ms in run "after the typing fix (amount typing only)"',
  },
  pickerOpen: {
    max: 80,
    basis:
      "78 ms on 2026-12-10 at commit `124ceee423`, under a load average of 12 (the picker was last recorded at 227 ms, before its fixes); 3% margin",
  },
  pickerFilter: {
    max: 30,
    basis:
      "24 ms in the same measurement as the picker's open; 25% margin, as a 30 ms figure moves by a few ms run to run",
  },
  mountRemoveHeapRatio: {
    max: 1.3,
    basis:
      'the developer accepted × 1.25 (see Sign-offs); × 1.250 in run "page WalletConnect client", 0.05 noise margin',
  },
  mountRemoveDetachedRoots: {
    max: 0,
    basis: "a removed widget leaves nothing reachable",
  },
  stakeFlowsHeapGrowth: {
    max: 8_000_000,
    basis: '6.92 MB in run "stake flows measurable"; 16% margin',
  },
};

const median = (values: ReadonlyArray<number>): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? Number.NaN)
    : ((sorted[middle - 1] ?? Number.NaN) + (sorted[middle] ?? Number.NaN)) / 2;
};

/** A measure's figure for a pass: the median, or the worst run where the gate reads it. */
const figure = (measure: MeasureId, samples: Samples): number | undefined => {
  if (samples._tag === "NotMeasurable") return undefined;
  return measure === "mountRemoveDetachedRoots"
    ? Math.max(...samples.values)
    : median(samples.values);
};

/** The spec §8 gates, each over the measures it holds to their budgets in every pass. */
const gates = {
  earnReady: { title: "Earn ready", measures: ["earnReady"] },
  amountTyping: { title: "Amount typing", measures: ["amountTyping"] },
  picker: {
    title: "500-token picker open and filter",
    measures: ["pickerOpen", "pickerFilter"],
  },
  mountRemove: {
    title: "20 mount/remove cycles",
    measures: ["mountRemoveHeapRatio", "mountRemoveDetachedRoots"],
  },
  stakeFlows: {
    title: "5 stake flows' heap growth",
    measures: ["stakeFlowsHeapGrowth"],
  },
} as const satisfies Record<
  string,
  { title: string; measures: ReadonlyArray<BudgetedMeasure> }
>;

type GateId = keyof typeof gates;

type GateStatus = "pass" | "fail" | "not yet measurable";

export type GateResult = {
  readonly gate: GateId;
  readonly status: GateStatus;
  /** Why the gate cannot be read yet. */
  readonly reason?: string;
};

const gateIds = Object.keys(gates) as ReadonlyArray<GateId>;

const evaluateGate = (
  gate: GateId,
  passes: ReadonlyArray<Pass>
): GateResult => {
  const checked: ReadonlyArray<BudgetedMeasure> = gates[gate].measures;
  for (const pass of passes) {
    for (const measure of checked) {
      const samples = pass[measure];
      if (samples._tag === "NotMeasurable") {
        return { gate, status: "not yet measurable", reason: samples.reason };
      }
    }
  }
  const passed = passes.every((pass) =>
    checked.every(
      (measure) =>
        (figure(measure, pass[measure]) ?? Number.NaN) <= budgets[measure].max
    )
  );
  return { gate, status: passed ? "pass" : "fail" };
};

export const evaluateGates = (
  passes: ReadonlyArray<Pass>
): ReadonlyArray<GateResult> =>
  gateIds.map((gate) => evaluateGate(gate, passes));

export type PassDifference = {
  readonly measure: MeasureId;
  readonly first: number;
  readonly second: number;
  /** |second − first| ÷ first; 0 when both are 0. */
  readonly difference: number;
  /** Under the 5% the issue allows between two passes on the same build. */
  readonly within: boolean;
};

/** How far each measured median moved from the first pass to the second. */
export const passDifferences = (
  passes: ReadonlyArray<Pass>
): ReadonlyArray<PassDifference> => {
  const [firstPass, secondPass] = passes;
  if (firstPass === undefined || secondPass === undefined) return [];
  return (Object.keys(measures) as ReadonlyArray<MeasureId>).flatMap(
    (measure) => {
      const first = figure(measure, firstPass[measure]);
      const second = figure(measure, secondPass[measure]);
      if (first === undefined || second === undefined) return [];
      const difference =
        first === second ? 0 : Math.abs(second - first) / Math.abs(first);
      return [
        { measure, first, second, difference, within: difference < 0.05 },
      ];
    }
  );
};

/** A figure in its measure's unit, as `PERF.md` shows it. */
export const formatValue = (measure: MeasureId, value: number) => {
  switch (measures[measure].unit) {
    case "ms":
      return `${Math.round(value)} ms`;
    case "ratio":
      return `× ${value.toFixed(3)}`;
    case "count":
      return String(value);
    case "bytes":
      return `${(value / 1_000_000).toFixed(2)} MB`;
  }
};

const formatSamples = (measure: MeasureId, samples: Samples) => {
  const value = figure(measure, samples);
  return value === undefined
    ? "not yet measurable"
    : formatValue(measure, value);
};

/** Diagnostic only: these samples must never be evaluated against local budgets. */
export const renderDelayedEarn = (
  passes: ReadonlyArray<Pick<Pass, "earnReady">>
) =>
  passes
    .map(
      ({ earnReady }, index) =>
        `Delayed API · Earn ready (pass ${index + 1}): ${formatSamples("earnReady", earnReady)}`
    )
    .join("\n");

/** Why the widget could not run its measures, once per reason. */
const notMeasurableNotes = (
  passes: ReadonlyArray<Pass>,
  included: ReadonlyArray<MeasureId>
) => {
  const notes = new Map<string, Array<string>>();
  for (const pass of passes) {
    for (const measure of included) {
      const samples = pass[measure];
      if (samples._tag === "Measured") continue;
      const titles = notes.get(samples.reason) ?? [];
      if (!titles.includes(measures[measure].title)) {
        titles.push(measures[measure].title);
      }
      notes.set(samples.reason, titles);
    }
  }
  return [...notes].map(
    ([reason, titles]) => `- ${reason} (${titles.join("; ")}).`
  );
};

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

const table = (
  header: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>
) =>
  [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");

export type RunDetails = {
  /** What the run measures, such as "1.0.0" or "after the picker change". */
  readonly label: string;
  readonly date: string;
  readonly commit: string;
  readonly branch: string;
  readonly browser: string;
  readonly runs: number;
  readonly cpuThrottling: number;
  /** The machine's 1-minute load average when the run started and ended. */
  readonly load: string;
  /** The measures the run took; its section shows only their gates and rows. */
  readonly measures: ReadonlyArray<MeasureId>;
  readonly passes: ReadonlyArray<Pass>;
};

export type RunSection = { readonly label: string; readonly markdown: string };

const runHeading = (label: string) => `## Run: ${label}`;

/** A run's `PERF.md` section: gates, recorded measures, pass-to-pass difference. */
export const renderRun = (run: RunDetails): RunSection => {
  const included = (measure: MeasureId) => run.measures.includes(measure);
  const results = evaluateGates(run.passes).filter((result) =>
    gates[result.gate].measures.every(included)
  );
  const passColumns = run.passes.map(
    (_, index) => `Widget (pass ${index + 1})`
  );
  const gateRows = results.flatMap((result) =>
    gates[result.gate].measures.map((measure, index) => [
      index === 0 ? gates[result.gate].title : "",
      measures[measure].title,
      `≤ ${formatValue(measure, budgets[measure].max)}`,
      ...run.passes.map((pass) => formatSamples(measure, pass[measure])),
      index === 0 ? result.status : "",
    ])
  );
  const recordedRows = (["earnToReview", "frameSettle"] as const)
    .filter(included)
    .map((measure) => [
      measures[measure].title,
      ...run.passes.map((pass) => formatSamples(measure, pass[measure])),
    ]);
  const notes = notMeasurableNotes(run.passes, run.measures);
  const differences = passDifferences(run.passes);
  const unsteady = differences.filter((row) => !row.within);

  const markdown = [
    runHeading(run.label),
    "",
    `${run.date}, commit \`${run.commit}\` on \`${run.branch}\`; ${run.browser}, ${run.cpuThrottling}× CPU throttling; median of ${run.runs} runs per pass, ${run.passes.length} passes on the same builds; load average ${run.load}.`,
    "",
    "### Gates",
    "",
    table(["Gate", "Measure", "Budget", ...passColumns, "Status"], gateRows),
    "",
    ...(notes.length === 0
      ? []
      : [
          "Not yet measurable, with what the warm-up run hit:",
          "",
          ...notes,
          "",
        ]),
    ...(recordedRows.length === 0
      ? []
      : [
          "### Recorded only",
          "",
          table(["Measure", ...passColumns], recordedRows),
          "",
        ]),
    // A single pass, or passes without a common measure, have none.
    ...(differences.length === 0
      ? []
      : [
          "### Pass to pass",
          "",
          unsteady.length === 0
            ? "Every median measured in both passes moved by under 5%."
            : `Moved by 5% or more: ${unsteady.map((row) => measures[row.measure].title).join("; ")}.`,
          "",
          table(
            ["Measure", "Pass 1", "Pass 2", "Difference"],
            differences.map((row) => [
              measures[row.measure].title,
              formatValue(row.measure, row.first),
              formatValue(row.measure, row.second),
              percent(row.difference),
            ])
          ),
          "",
        ]),
  ].join("\n");
  return { label: run.label, markdown };
};

const signOffsHeading = "## Sign-offs";

const signOffsIntro = [
  signOffsHeading,
  "",
  "A gate is loosened only with the developer's sign-off, recorded here (spec §8).",
  "",
].join("\n");

/**
 * The new `PERF.md`: `intro` (regenerated), then each run section, the one
 * with `run`'s label replaced and a new label appended, then the sign-offs,
 * kept as written.
 */
export const updatePerfReport = (
  existing: string | undefined,
  intro: string,
  run: RunSection
): string => {
  const sections = (existing ?? "")
    .split(/^(?=## )/mu)
    .filter((section) => section.startsWith("## "));
  const runs = sections.filter((section) => section.startsWith("## Run: "));
  const signOffs =
    sections.find((section) => section.startsWith(signOffsHeading)) ??
    signOffsIntro;
  const heading = runHeading(run.label);
  const replaced = runs.some((section) => section.startsWith(`${heading}\n`))
    ? runs.map((section) =>
        section.startsWith(`${heading}\n`) ? run.markdown : section
      )
    : [...runs, run.markdown];
  return [intro, ...replaced, signOffs]
    .map((part) => `${part.trimEnd()}\n`)
    .join("\n");
};
