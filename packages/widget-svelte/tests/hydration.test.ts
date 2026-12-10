/**
 * Hydration as SvelteKit does it: the server's markup is in the page before
 * the component's module runs, and the app hydrates it in a later task, once
 * its chunks have loaded. Its own file, so no other test defines the element
 * first.
 */
import { hydrate, unmount } from "svelte";
import { expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import { props } from "./hydration/props.ts";

/** The next task: the element checks its configuration in a microtask. */
const nextTask = () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(() => resolve());
  return promise;
};

it("configures the server-rendered element before it upgrades", async () => {
  const configErrors = vi.fn();
  const target = document.createElement("div");
  target.addEventListener("yield-config-error", configErrors);
  document.body.append(target);
  target.innerHTML = await commands.renderOnServer(
    "./tests/hydration/server.ts"
  );
  const element = target.querySelector("yield-widget");

  // Imported after the markup, as a page loads the app's chunks: the
  // module's load is what this test exercises.
  const { YieldWidget } = await import("../src/index.ts");
  await nextTask();
  const component = hydrate(YieldWidget, { target, props });
  try {
    await nextTask();

    expect(target.querySelector("yield-widget")).toBe(element);
    expect(element).toBeInstanceOf(customElements.get("yield-widget"));
    expect(element?.id).toBe("earn");
    expect(element?.apiKey).toBe("key");
    expect(element?.appearance).toBe(props.appearance);
    expect(configErrors).not.toHaveBeenCalled();
  } finally {
    void unmount(component);
  }
});
