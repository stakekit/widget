/**
 * `<yield-widget>` on a page whose Content Security Policy allows no inline
 * styles. The browser drops a `style` attribute set with `setAttribute`
 * there, so the host's appearance must reach the theme root another way.
 */
import { afterEach, describe, expect, it } from "vitest";

import { color } from "../../../src/ui/tokens/color.stylex.ts";
import { mountYieldWidget } from "../../support/mount-yield-widget.ts";
import { leaveApiUnanswered } from "../../support/unanswered-api.ts";

leaveApiUnanswered();

afterEach(() => {
  document.body.replaceChildren();
});

/** A document of its own under the policy, and what the policy refused. */
const strictPage = async () => {
  const frame = document.createElement("iframe");
  frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="style-src 'self'">`;
  const loaded = Promise.withResolvers<void>();
  frame.addEventListener("load", () => loaded.resolve(), { once: true });
  document.body.append(frame);
  await loaded.promise;
  const page = frame.contentDocument;
  if (page === null) throw new Error("the iframe has no document");
  const refused: Array<string> = [];
  page.addEventListener("securitypolicyviolation", (event) => {
    refused.push(event.effectiveDirective);
  });
  return { page, refused };
};

describe("Under a host's policy without inline styles", () => {
  it("applies the host's appearance, its changes and what they remove", async () => {
    const { page, refused } = await strictPage();
    // The policy holds here: the only style it refuses is this one.
    page.body.setAttribute("style", "margin: 40px");
    await expect.poll(() => refused).toEqual(["style-src-attr"]);

    const widget = await mountYieldWidget(
      {
        apiKey: "key",
        appearance: {
          colors: { light: { accent: "#0E7C66" } },
          radius: { shell: "4px" },
        },
      },
      { container: page.body }
    );
    const themed = () => {
      const root = widget.root.querySelector("[data-sk-root]");
      const frame = widget.frame();
      const view = page.defaultView;
      if (root === null || frame === null || view === null) return null;
      return {
        accent: view
          .getComputedStyle(root)
          .getPropertyValue(color.accent.slice("var(".length, -")".length))
          .trim(),
        frameRadius: view.getComputedStyle(frame).borderTopLeftRadius,
      };
    };
    await expect
      .poll(themed)
      .toEqual({ accent: "#0E7C66", frameRadius: "4px" });

    await widget.update({
      appearance: { colors: { light: { accent: "#7C3AED" } } },
    });
    await expect
      .poll(themed)
      .toEqual({ accent: "#7C3AED", frameRadius: "20px" });

    expect(refused).toEqual(["style-src-attr"]);
    await widget.unmount();
  });
});
