import { describe, expect, it } from "vitest";

import {
  evaluateGates,
  type MeasureId,
  oldWidget,
  type Pass,
  passDifferences,
  renderRun,
  type Samples,
  updatePerfReport,
} from "../../scripts/perf/report.ts";

const measured = (...values: ReadonlyArray<number>): Samples => ({
  _tag: "Measured",
  values,
});

const notMeasurable: Samples = {
  _tag: "NotMeasurable",
  reason: "no Earn page",
};

/** Samples around `value`, with `value` as their median. */
const around = (value: number) => measured(value * 0.98, value, value * 1.01);

/** A pass at the old widget's recorded figures, every test's start. */
const atOldFigures: Pass = {
  earnReady: around(oldWidget.earnReady.value),
  amountTyping: around(oldWidget.amountTyping.value),
  pickerOpen: around(oldWidget.pickerOpen.value),
  pickerFilter: around(oldWidget.pickerFilter.value),
  mountRemoveHeapRatio: measured(1.01, 1.02, 1.03),
  mountRemoveDetachedRoots: measured(0, 0, 0),
  stakeFlowsHeapGrowth: around(oldWidget.stakeFlowsHeapGrowth.value),
  earnToReview: measured(300, 320, 310),
  frameSettle: measured(600, 610, 590),
};

const pass = (changes: Partial<Record<MeasureId, Samples>>): Pass => ({
  ...atOldFigures,
  ...changes,
});

const statusOf = (passes: ReadonlyArray<Pass>, gate: string) =>
  evaluateGates(passes).find((result) => result.gate === gate)?.status;

describe("evaluateGates", () => {
  it("passes a gate within 10% of the old widget's recorded figure and fails one above it", () => {
    const old = oldWidget.earnReady.value;
    expect(
      statusOf([pass({ earnReady: around(old * 1.09) })], "earnReady")
    ).toBe("pass");
    expect(
      statusOf([pass({ earnReady: around(old * 1.11) })], "earnReady")
    ).toBe("fail");
  });

  it("fails amount typing at 100 ms", () => {
    expect(
      statusOf(
        [pass({ amountTyping: measured(100, 101, 102) })],
        "amountTyping"
      )
    ).toBe("fail");
  });

  it("fails the picker gate when either opening or filtering is too slow", () => {
    expect(
      statusOf(
        [pass({ pickerFilter: around(oldWidget.pickerFilter.value * 1.5) })],
        "picker"
      )
    ).toBe("fail");
    expect(statusOf([pass({})], "picker")).toBe("pass");
  });

  it("fails mount/remove when any run leaves a detached root, or the heap grows past 10%", () => {
    expect(
      statusOf(
        [pass({ mountRemoveDetachedRoots: measured(0, 1, 0) })],
        "mountRemove"
      )
    ).toBe("fail");
    expect(
      statusOf(
        [pass({ mountRemoveHeapRatio: measured(1.2, 1.15, 1.12) })],
        "mountRemove"
      )
    ).toBe("fail");
    expect(statusOf([pass({})], "mountRemove")).toBe("pass");
  });

  it("reports a gate the widget cannot run as not yet measurable", () => {
    expect(statusOf([pass({ earnReady: notMeasurable })], "earnReady")).toBe(
      "not yet measurable"
    );
  });

  it("passes a gate only when every pass passes it", () => {
    expect(
      statusOf(
        [
          pass({}),
          pass({
            stakeFlowsHeapGrowth: around(
              oldWidget.stakeFlowsHeapGrowth.value * 2
            ),
          }),
        ],
        "stakeFlows"
      )
    ).toBe("fail");
  });
});

describe("passDifferences", () => {
  it("flags a median that moved 5% or more between passes", () => {
    const differences = passDifferences([
      pass({ earnReady: measured(1000, 1000, 1000) }),
      pass({ earnReady: measured(1040, 1060, 1050) }),
    ]);
    const earnReady = differences.find((row) => row.measure === "earnReady");
    const typing = differences.find((row) => row.measure === "amountTyping");

    expect(earnReady?.difference).toBeCloseTo(0.05);
    expect(earnReady?.within).toBe(false);
    expect(typing).toMatchObject({ difference: 0, within: true });
  });

  it("leaves out measures without samples", () => {
    const differences = passDifferences([
      pass({ earnReady: notMeasurable }),
      pass({ earnReady: notMeasurable }),
    ]);

    expect(differences.some((row) => row.measure === "earnReady")).toBe(false);
  });
});

describe("renderRun", () => {
  it("shows only the gates and recorded measures the run took", () => {
    const notRun: Samples = { _tag: "NotMeasurable", reason: "not run" };
    const onlyStakeFlows: Pass = {
      ...atOldFigures,
      earnReady: notRun,
      frameSettle: notRun,
    };
    const { markdown } = renderRun({
      label: "stake flows",
      date: "2026-12-10",
      commit: "abc",
      branch: "branch",
      browser: "Chromium",
      runs: 3,
      cpuThrottling: 4,
      load: "1.0 → 1.0",
      measures: ["stakeFlowsHeapGrowth", "earnToReview"],
      passes: [onlyStakeFlows],
    });

    expect(markdown).toContain("5 stake flows' heap growth");
    expect(markdown).toContain("Page transition: Earn → Review");
    expect(markdown).not.toContain("Earn ready");
    expect(markdown).not.toContain("Frame height");
    expect(markdown).not.toContain("not run");
  });
});

describe("updatePerfReport", () => {
  const run = (label: string, body: string) => ({
    label,
    markdown: `## Run: ${label}\n\n${body}\n`,
  });

  it("replaces the run with the same label and keeps the others and the sign-offs", () => {
    const existing = [
      "# Performance",
      "",
      "Intro.",
      "",
      "## Run: after the Design System",
      "",
      "old numbers",
      "",
      "## Run: after Earn",
      "",
      "earn numbers",
      "",
      "## Sign-offs",
      "",
      "- 2027-01-02: loosened by the developer.",
      "",
    ].join("\n");

    const updated = updatePerfReport(
      existing,
      "# Performance\n\nIntro.\n",
      run("after the Design System", "new numbers")
    );

    expect(updated).toContain("new numbers");
    expect(updated).not.toContain("old numbers");
    expect(updated).toContain("earn numbers");
    expect(updated).toContain("- 2027-01-02: loosened by the developer.");
    expect(updated.indexOf("new numbers")).toBeLessThan(
      updated.indexOf("earn numbers")
    );
  });

  it("appends a new run after the earlier ones and starts the sign-offs when missing", () => {
    const updated = updatePerfReport(
      undefined,
      "# Performance\n\nIntro.\n",
      run("1.0.0", "release numbers")
    );

    expect(updated).toContain("## Run: 1.0.0");
    expect(updated.indexOf("## Run: 1.0.0")).toBeLessThan(
      updated.indexOf("## Sign-offs")
    );
  });
});
