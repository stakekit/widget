/**
 * `perf:compare`'s numbers: medians, the spec §8 gates against the old
 * widget's recorded figures, the pass-to-pass difference, and `PERF.md`.
 * Pure, so the gates are tested without a browser.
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

/** The measures a gate compares with the old widget. */
type BaselineMeasure =
  | "earnReady"
  | "amountTyping"
  | "pickerOpen"
  | "pickerFilter"
  | "stakeFlowsHeapGrowth";

/**
 * The old widget's (`0.0.x`, React) figures the gates compare with, as
 * `PERF.md` recorded them while both widgets were measured side by side: for
 * each measure, the slower of the two passes of the last run that measured
 * it, on the same fixtures, machine settings and throttling.
 */
export const oldWidget: Readonly<
  Record<BaselineMeasure, { readonly value: number; readonly run: string }>
> = {
  earnReady: { value: 1199, run: "after the removal leak fix" },
  amountTyping: { value: 18, run: "after the typing fix (amount typing only)" },
  pickerOpen: { value: 81, run: "after the removal leak fix" },
  pickerFilter: { value: 35, run: "after the removal leak fix" },
  stakeFlowsHeapGrowth: { value: 7_890_000, run: "stake flows measurable" },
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

type GateCheck = {
  /** The measures the gate reads. */
  readonly measures: ReadonlyArray<MeasureId>;
  readonly limit: string;
  readonly passes: (widget: (measure: MeasureId) => number) => boolean;
};

const withinOld = (
  measure: BaselineMeasure,
  widget: (m: MeasureId) => number
) => widget(measure) <= oldWidget[measure].value * 1.1;

/** The spec §8 gates; each holds against every pass. */
const gates = {
  earnReady: {
    title: "Earn ready",
    measures: ["earnReady"],
    limit: "≤ old × 1.10",
    passes: (widget) => withinOld("earnReady", widget),
  },
  amountTyping: {
    title: "Amount typing",
    measures: ["amountTyping"],
    limit: "≤ old × 1.10 and < 100 ms",
    passes: (widget) =>
      withinOld("amountTyping", widget) && widget("amountTyping") < 100,
  },
  picker: {
    title: "500-token picker open and filter",
    measures: ["pickerOpen", "pickerFilter"],
    limit: "each ≤ old × 1.10",
    passes: (widget) =>
      withinOld("pickerOpen", widget) && withinOld("pickerFilter", widget),
  },
  mountRemove: {
    title: "20 mount/remove cycles",
    measures: ["mountRemoveHeapRatio", "mountRemoveDetachedRoots"],
    limit: "heap ≤ first mount × 1.10, no detached roots",
    passes: (widget) =>
      widget("mountRemoveHeapRatio") <= 1.1 &&
      widget("mountRemoveDetachedRoots") === 0,
  },
  stakeFlows: {
    title: "5 stake flows' heap growth",
    measures: ["stakeFlowsHeapGrowth"],
    limit: "≤ old × 1.10",
    passes: (widget) => withinOld("stakeFlowsHeapGrowth", widget),
  },
} as const satisfies Record<string, GateCheck & { title: string }>;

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
  const check: GateCheck = gates[gate];
  for (const pass of passes) {
    for (const measure of check.measures) {
      const samples = pass[measure];
      if (samples._tag === "NotMeasurable") {
        return { gate, status: "not yet measurable", reason: samples.reason };
      }
    }
  }
  const read = (pass: Pass) => (measure: MeasureId) =>
    figure(measure, pass[measure]) ?? Number.NaN;
  const passed = passes.every((pass) => check.passes(read(pass)));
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

const formatValue = (measure: MeasureId, value: number) => {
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

const isBaselineMeasure = (measure: MeasureId): measure is BaselineMeasure =>
  Object.hasOwn(oldWidget, measure);

/** The old widget's recorded figure of a measure, where a gate reads one. */
const oldFigure = (measure: MeasureId) =>
  isBaselineMeasure(measure)
    ? formatValue(measure, oldWidget[measure].value)
    : "—";

/** `widget ÷ old` of a pass, where both have a figure. */
const ratio = (pass: Pass, measure: MeasureId) => {
  const value = figure(measure, pass[measure]);
  if (value === undefined || !isBaselineMeasure(measure)) return "—";
  return `${(value / oldWidget[measure].value).toFixed(2)}`;
};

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
  const passNames = run.passes.map((_, index) => `pass ${index + 1}`);
  const gateRows = results.flatMap((result) =>
    gates[result.gate].measures.map((measure, index) => [
      index === 0 ? gates[result.gate].title : "",
      measures[measure].title,
      oldFigure(measure),
      ...run.passes.flatMap((pass) => [
        formatSamples(measure, pass[measure]),
        ratio(pass, measure),
      ]),
      index === 0 ? gates[result.gate].limit : "",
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
  const passColumns = (columns: ReadonlyArray<string>) =>
    passNames.flatMap((name) => columns.map((column) => `${column} (${name})`));

  const markdown = [
    runHeading(run.label),
    "",
    `${run.date}, commit \`${run.commit}\` on \`${run.branch}\`; ${run.browser}, ${run.cpuThrottling}× CPU throttling; median of ${run.runs} runs per pass, ${run.passes.length} passes on the same builds; load average ${run.load}.`,
    "",
    "### Gates",
    "",
    table(
      [
        "Gate",
        "Measure",
        "Old widget (recorded)",
        ...passColumns(["Widget", "ratio"]),
        "Limit",
        "Status",
      ],
      gateRows
    ),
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
          table(["Measure", ...passColumns(["Widget"])], recordedRows),
          "",
        ]),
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
