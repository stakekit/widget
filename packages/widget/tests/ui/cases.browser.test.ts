import { describe, expect, it } from "@effect/vitest";
import axe from "axe-core";
import { Effect } from "effect";
import { BrowserCase } from "effect/ui/html/testing";
import { vi } from "vitest";

import { caseThemes, designSystemCases } from "../../src/ui/cases.ts";
import { caseStage } from "../support/case-stage.ts";
import { waitForEntrance } from "../support/overlay-stage.ts";

// WCAG 2.2 A and AA; best practices such as landmarks and heading order
// concern pages, not a part on its own.
const wcag = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const violations = (host: Element, contrastExempt: boolean) =>
  Effect.promise(() =>
    axe.run(host, {
      runOnly: { type: "tag", values: wcag },
      rules: contrastExempt ? { "color-contrast": { enabled: false } } : {},
    })
  ).pipe(
    Effect.map(({ violations }) =>
      violations.map(
        ({ id, nodes }) =>
          `${id}: ${nodes.map((node) => node.failureSummary ?? "").join("; ")}`
      )
    )
  );

describe.each(caseThemes)("Design System Cases in $name", (theme) => {
  for (const { part, name, case: c } of designSystemCases) {
    it.effect(
      `${part}/${name} has no accessibility violation or console error`,
      () =>
        Effect.gen(function* () {
          const consoleError = vi.spyOn(console, "error");
          const stage = yield* caseStage(theme.settings);
          yield* BrowserCase.mount(c, stage.root);
          // Axe reads a popup still at opacity 0 as absent, and so reports the
          // page hidden behind it.
          yield* Effect.forEach(
            stage.root.querySelectorAll("[data-starting-style]"),
            waitForEntrance
          );

          expect(yield* violations(stage.host, theme.contrastExempt)).toEqual(
            []
          );
          expect(consoleError).not.toHaveBeenCalled();
          consoleError.mockRestore();
        })
    );
  }
});
