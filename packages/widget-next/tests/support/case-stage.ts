import { Effect } from "effect";

import { shadowSheet } from "../../src/app/element/stylesheets.ts";
import { caseThemeRoot } from "../../src/ui/cases.ts";
import type { ThemeSettings } from "../../src/ui/composition.ts";

/**
 * Where a Design System Case or part mounts in a browser test: a theme root
 * in an open shadow root that has adopted the element's shadow sheet, as
 * inside `<yield-widget>`; removed when the test's scope closes.
 */
export const caseStage = (settings: ThemeSettings) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const host = document.createElement("div");
      const shadow = host.attachShadow({ mode: "open" });
      shadow.adoptedStyleSheets = [shadowSheet(document)];
      document.body.append(host);
      return { host, root: caseThemeRoot(shadow, settings) };
    }),
    ({ host }) => Effect.sync(() => host.remove())
  );
