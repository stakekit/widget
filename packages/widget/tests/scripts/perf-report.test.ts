import { describe, expect, it } from "vitest";

import {
  evaluateGates,
  type MeasureId,
  type Pass,
  passDifferences,
  renderDelayedEarn,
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

/** Samples with `value` as their median, spread around it. */
const around = (value: number) => measured(value * 0.9, value, value * 1.1);

/** A pass at this machine's latest figures, every test's start. */
const latest: Pass = {
  earnReady: around(1262),
  amountTyping: around(18),
  pickerOpen: around(78),
  pickerFilter: around(24),
  mountRemoveHeapRatio: around(1.25),
  mountRemoveDetachedRoots: measured(0, 0, 0),
  stakeFlowsHeapGrowth: around(6_920_000),
  earnToReview: around(325),
  frameSettle: around(2150),
};

const pass = (changes: Partial<Record<MeasureId, Samples>>): Pass => ({
  ...latest,
  ...changes,
});

const statusOf = (passes: ReadonlyArray<Pass>, gate: string) =>
  evaluateGates(passes).find((result) => result.gate === gate)?.status;

describe("evaluateGates", () => {
  it("passes every gate at this machine's latest figures", () => {
    expect(
      evaluateGates([latest, latest]).map((result) => result.status)
    ).toStrictEqual(["pass", "pass", "pass", "pass", "pass"]);
  });

  it.each([
    ["earnReady", "earnReady", 1300, 1301],
    ["amountTyping", "amountTyping", 20, 21],
    ["picker", "pickerOpen", 80, 81],
    ["picker", "pickerFilter", 30, 31],
    ["mountRemove", "mountRemoveHeapRatio", 1.3, 1.31],
    ["stakeFlows", "stakeFlowsHeapGrowth", 8_000_000, 8_100_000],
  ] as const)(
    "holds %s's %s to its budget: %d passes, %d fails",
    (gate, measure, atBudget, overBudget) => {
      expect(statusOf([pass({ [measure]: around(atBudget) })], gate)).toBe(
        "pass"
      );
      expect(statusOf([pass({ [measure]: around(overBudget) })], gate)).toBe(
        "fail"
      );
    }
  );

  it("fails mount/remove when any run leaves a detached root", () => {
    expect(
      statusOf(
        [pass({ mountRemoveDetachedRoots: measured(0, 1, 0) })],
        "mountRemove"
      )
    ).toBe("fail");
  });

  it("leaves Earn → Review and the frame's mount ungated", () => {
    expect(
      evaluateGates([
        pass({ earnToReview: around(5000), frameSettle: around(9000) }),
      ]).every((result) => result.status === "pass")
    ).toBe(true);
  });

  it("reports a gate the widget cannot run as not yet measurable", () => {
    expect(statusOf([pass({ earnReady: notMeasurable })], "earnReady")).toBe(
      "not yet measurable"
    );
  });

  it("passes a gate only when every pass passes it", () => {
    expect(
      statusOf(
        [pass({}), pass({ stakeFlowsHeapGrowth: around(9_000_000) })],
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

describe("renderDelayedEarn", () => {
  it("reports delayed medians separately, without applying the local gate", () => {
    const output = renderDelayedEarn([
      { earnReady: measured(2600, 1800, 2000) },
      { earnReady: notMeasurable },
    ]);

    expect(output).toContain("Delayed API · Earn ready (pass 1): 2000 ms");
    expect(output).toContain("pass 2): not yet measurable");
    expect(output).not.toMatch(/budget|fail|≤/iu);
  });
});

describe("renderRun", () => {
  it("shows only the gates and recorded measures the run took", () => {
    const notRun: Samples = { _tag: "NotMeasurable", reason: "not run" };
    const onlyStakeFlows: Pass = {
      ...latest,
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
    expect(markdown).toContain("≤ 8.00 MB");
  });

  it.each([
    ["a single pass", [latest], false],
    ["two passes", [latest, latest], true],
  ])("compares the passes only when there are two: %s", (_, passes, shown) => {
    const { markdown } = renderRun({
      label: "1.0.0",
      date: "2026-12-10",
      commit: "abc",
      branch: "branch",
      browser: "Chromium",
      runs: 3,
      cpuThrottling: 4,
      load: "1.0 → 1.0",
      measures: ["earnReady"],
      passes,
    });

    expect(markdown.includes("### Pass to pass")).toBe(shown);
    expect(markdown.includes("moved by under 5%")).toBe(shown);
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
