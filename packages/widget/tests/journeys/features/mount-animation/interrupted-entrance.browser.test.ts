import { settle } from "../../../support/mount-yield-widget.ts";
import { enableAnimations, mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

/** Whether the Earn page is visibly dropping in, past the entrance's delay. */
const droppingIn = (root: Element | ShadowRoot) =>
  root instanceof ShadowRoot &&
  root.getAnimations().some(({ effect }) => {
    if (!(effect instanceof KeyframeEffect)) return false;
    const { delay = 0, progress } = effect.getComputedTiming();
    return (
      // The page transition around it drops in too, without a delay.
      delay > 0 &&
      typeof progress === "number" &&
      progress > 0 &&
      progress < 1 &&
      !!effect.target?.querySelector("[data-testid='earn-mount-skeleton']")
    );
  });

/** Hosts keep the widget in tabs, drawers and dialogs, which do either. */
const interruptions: Readonly<
  Record<string, (container: HTMLElement) => Promise<void>>
> = {
  "hides an element around it": async (container) => {
    container.style.display = "none";
    await settle();
    container.style.display = "";
  },
  "moves it in the document": async (container) => {
    const next = document.createElement("section");
    container.append(next);
    next.append(...container.querySelectorAll("yield-widget"));
  },
};

describe("Earn's entrance on the first mount", () => {
  for (const [name, interrupt] of Object.entries(interruptions)) {
    it(`keeps Earn and completes the mount animation when the host ${name}`, async () => {
      enableAnimations();
      const container = document.body.appendChild(
        document.createElement("div")
      );
      let completed = 0;
      const errors: Array<string> = [];
      const app = await mountWidget(
        { disableInitLayoutAnimation: false },
        {
          container,
          listeners: {
            "yield-mount-animation-complete": () => {
              completed += 1;
            },
            "yield-error": ({ detail }) => errors.push(detail.message),
          },
        }
      );
      await expect
        .poll(() => droppingIn(app.root), { interval: 20, timeout: 4_000 })
        .toBe(true);

      await interrupt(container);

      await expect.poll(() => completed, { timeout: 4_000 }).toBe(1);
      await expect.element(app.getByTestId("select-opportunity")).toBeVisible();
      expect(errors).toEqual([]);

      await app.unmount();
      container.remove();
    });
  }
});
