import { delay, HttpResponse, http } from "msw";

import { yieldApiYieldDtoFixture } from "../../../fixtures/index.ts";
import { yieldApiRoute } from "../../../mocks/api-routes.ts";
import {
  enableAnimations,
  type MountedWidget,
  mountWidget,
} from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

const liveTokenSymbol = "READY";
const animationDeadlineMs = 4_000;

const nextAnimationFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const containerHeight = (app: MountedWidget) =>
  app.frame()?.getBoundingClientRect().height ?? -1;

/** How many sampled heights sit between closed and fully open. */
const intermediateHeights = (heights: ReadonlyArray<number>) => {
  const fullHeight = Math.max(...heights);
  return heights.filter((height) => height > 2 && height < fullHeight - 1)
    .length;
};

describe("compact mount geometry", () => {
  for (const variant of ["default", "zerion"] as const) {
    it(`keeps the ${variant} skeleton target stable while data resolves`, async ({
      worker,
    }) => {
      enableAnimations();

      const baseYield = yieldApiYieldDtoFixture();
      const readyYield = yieldApiYieldDtoFixture({
        outputToken: {
          ...baseYield.token,
          name: "Mount-ready token",
          symbol: liveTokenSymbol,
        },
      });
      let yieldResponseSent = false;
      let mountAnimationComplete = false;
      let decodedDataWasHiddenBeforeCompletion = false;

      worker.use(
        http.get(yieldApiRoute("/v1/yields"), async () => {
          await delay(100);
          yieldResponseSent = true;

          return HttpResponse.json({
            items: [readyYield],
            total: 1,
            limit: 20,
            offset: 0,
          });
        }),
        http.get(yieldApiRoute(`/v1/yields/${readyYield.id}`), () =>
          HttpResponse.json(readyYield)
        )
      );

      // Zerion's chain picker slot stays empty, as its `chainModal` rendered
      // nothing.
      const variantConfig =
        variant === "zerion"
          ? { language: "fr" as const, variant }
          : { variant };
      // The frame's height in every frame painted since it first drew, from
      // its insertion: sampling only once `mountWidget` returns starts late
      // when load delays that return past the reveal.
      const containerHeights: Array<number> = [];
      const sampling = { on: true };
      const app = await mountWidget(
        { ...variantConfig, disableInitLayoutAnimation: false },
        {
          listeners: {
            "yield-mount-animation-complete": () => {
              mountAnimationComplete = true;
            },
          },
          onInserted: (frame) => {
            const sample = () => {
              if (!sampling.on) return;
              const drawn = frame();
              if (drawn)
                containerHeights.push(drawn.getBoundingClientRect().height);
              requestAnimationFrame(sample);
            };
            requestAnimationFrame(sample);
          },
        }
      );
      const widgetContainer = app.frame();
      const skeleton = app.root.querySelector<HTMLElement>(
        "[data-testid='earn-mount-skeleton']"
      );
      const livePresentation = app.root.querySelector<HTMLElement>(
        "[data-testid='earn-live-presentation']"
      );

      expect(widgetContainer).not.toBeNull();
      expect(skeleton).not.toBeNull();
      expect(livePresentation).not.toBeNull();
      expect(livePresentation?.hasAttribute("inert")).toBe(true);
      expect(getComputedStyle(livePresentation as HTMLElement).visibility).toBe(
        "hidden"
      );

      const startedAt = performance.now();
      const skeletonHeights = [skeleton?.getBoundingClientRect().height ?? 0];
      let responseArrivedBeforeCompletion = false;

      while (
        !mountAnimationComplete &&
        performance.now() - startedAt < animationDeadlineMs
      ) {
        await nextAnimationFrame();

        const currentSkeleton = app.root.querySelector<HTMLElement>(
          "[data-testid='earn-mount-skeleton']"
        );
        if (currentSkeleton) {
          skeletonHeights.push(currentSkeleton.getBoundingClientRect().height);
        }

        if (yieldResponseSent && !mountAnimationComplete) {
          responseArrivedBeforeCompletion = true;
        }

        if (
          livePresentation?.textContent?.includes(liveTokenSymbol) &&
          !mountAnimationComplete
        ) {
          decodedDataWasHiddenBeforeCompletion =
            livePresentation.hasAttribute("inert") &&
            getComputedStyle(livePresentation).visibility === "hidden";
        }
      }
      sampling.on = false;

      expect(mountAnimationComplete).toBe(true);
      expect(responseArrivedBeforeCompletion).toBe(true);
      expect(decodedDataWasHiddenBeforeCompletion).toBe(true);
      expect(containerHeights[0]).toBeLessThan(2);
      expect(Math.max(...containerHeights)).toBeGreaterThan(300);
      expect(
        containerHeights.every(
          (height, index) =>
            index === 0 || height + 1 >= (containerHeights[index - 1] ?? 0)
        )
      ).toBe(true);
      // The reveal gate replaced the transition's fixed delay, not the
      // transition: the reveal is still an animation, so it passes through
      // intermediate heights. The gate's timing is pinned in
      // `mount-reveal-gate.test.ts`.
      expect(intermediateHeights(containerHeights)).toBeGreaterThan(2);
      expect(
        Math.max(...skeletonHeights) - Math.min(...skeletonHeights)
      ).toBeLessThan(1);

      await expect
        .element(
          app.getByTestId("select-opportunity").getByText(liveTokenSymbol)
        )
        .toBeVisible();
      expect(livePresentation?.hasAttribute("inert")).toBe(false);
      expect(getComputedStyle(livePresentation as HTMLElement).visibility).toBe(
        "visible"
      );

      await app.unmount();
    });
  }

  it("reveals in one step when the host disables the init layout animation", async () => {
    enableAnimations();
    let complete = false;
    const app = await mountWidget(
      { disableInitLayoutAnimation: true, variant: "default" },
      {
        listeners: {
          "yield-mount-animation-complete": () => {
            complete = true;
          },
        },
      }
    );
    const startedAt = performance.now();
    const heights = [containerHeight(app)];

    while (!complete && performance.now() - startedAt < animationDeadlineMs) {
      await nextAnimationFrame();
      heights.push(containerHeight(app));
    }
    await app.unmount();

    expect(complete).toBe(true);
    expect(Math.max(...heights)).toBeGreaterThan(300);
    // The height reaches its target in one step rather than ramping.
    expect(intermediateHeights(heights)).toBe(0);
  });

  it("starts a default remount with a clean translation generation", async () => {
    const generationCopy = "PREMIERE GENERATION";
    const frenchApp = await mountWidget({
      customTranslations: {
        fr: {
          translation: {
            details: { earn: generationCopy },
          },
        },
      },
      language: "fr",
      variant: "zerion",
    });

    await expect
      .poll(() => frenchApp.root.textContent)
      .toContain(generationCopy);
    await frenchApp.unmount();

    const defaultApp = await mountWidget({ variant: "default" });
    await expect
      .poll(() => defaultApp.root.textContent)
      .not.toContain(generationCopy);
    await expect.poll(() => defaultApp.root.textContent).toContain("Earn");
    await defaultApp.unmount();
  });
});
