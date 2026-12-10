/**
 * Hydration as Nuxt does it: the server's markup is in the page before the
 * component's module runs, and the app hydrates it in a later task, once its
 * chunks have loaded. Its own file, so no other test defines the element
 * first.
 */
import { expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

/** The next task: the element checks its configuration in a microtask. */
const nextTask = () =>
  new Promise<void>((resolve) => {
    setTimeout(() => resolve());
  });

it("configures the server-rendered element before it upgrades", async () => {
  const configErrors = vi.fn();
  const onConfigError = vi.fn();
  const container = document.createElement("div");
  container.addEventListener("yield-config-error", configErrors);
  document.body.append(container);
  container.innerHTML = await commands.renderOnServer(
    "./tests/hydration/server.ts"
  );
  const element = container.querySelector("yield-widget");

  // Imported after the markup, as a page loads the app's chunks: the
  // module's load is what this test exercises.
  const { appearance, createApp } = await import("./hydration/app.ts");
  await nextTask();
  createApp(onConfigError).mount(container);
  await nextTask();

  expect(container.querySelector("yield-widget")).toBe(element);
  expect(element).toBeInstanceOf(customElements.get("yield-widget"));
  expect(element?.apiKey).toBe("key");
  expect(element?.appearance).toBe(appearance);
  expect(configErrors).not.toHaveBeenCalled();
  expect(onConfigError).not.toHaveBeenCalled();
});
