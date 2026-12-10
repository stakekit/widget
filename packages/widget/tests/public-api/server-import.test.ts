import { describe, expect, it } from "vitest";

/**
 * Server rendering (Next.js, Nuxt, SvelteKit, Angular SSR) evaluates the
 * package and the framework wrappers in Node, which has no DOM: importing
 * them must not throw, and defining the element waits for a browser.
 */
// The first import transforms the whole root graph (seconds), not a hang.
describe("in Node, without a DOM", { timeout: 60_000 }, () => {
  it("imports the package root", async () => {
    expect(typeof globalThis.HTMLElement).toBe("undefined");

    // Dynamic on purpose: the test is that evaluating the module in Node
    // does not throw, which a static import would turn into a load error.
    const root = await import("../../src/index.ts");

    expect(root.yieldWidgetProperties).toContain("apiKey");
    expect(root.yieldWidgetEvents["yield-track"]).toBe("track");
  });

  it("imports /define without defining anything", async () => {
    await expect(import("../../src/define.ts")).resolves.toBeDefined();
  });
});
