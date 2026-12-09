import { Effect } from "effect";
import { BrowserCase } from "effect/ui/html/testing";

import { type Sample, sampleCases } from "../../src/ui/case-samples.ts";
import type { ThemeSettings } from "../../src/ui/composition.ts";
import { caseStage } from "./case-stage.ts";

/** The default theme: light, no preset, the Compact Layout's presentation. */
const defaultTheme: ThemeSettings = {
  appearance: {},
  appearancePreset: "default",
  colorScheme: "light",
  presentation: {
    callToActionSize: "lg",
    gutter: "md",
    surfaceStyle: "filled",
    tabsIndicator: "underline",
  },
};

/**
 * Mounts what `view` draws in a theme root inside an open shadow root
 * (`caseStage`), and returns that theme root, for reading computed styles.
 */
export const mountView = (
  view: Sample,
  settings: Partial<ThemeSettings> = {}
) =>
  Effect.gen(function* () {
    const stage = yield* caseStage({ ...defaultTheme, ...settings });
    yield* BrowserCase.mount(sampleCases("View", { view }).view, stage.root);
    return stage.root;
  });

/** The element in `root` with `data-testid` `testId`. */
export const byTestId = (root: Element, testId: string): Element => {
  const element = root.querySelector(`[data-testid="${testId}"]`);
  if (element === null) throw new Error(`No element with test id ${testId}`);
  return element;
};
