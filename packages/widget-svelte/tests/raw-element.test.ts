import "@stakekit/widget/define";
import { flushSync, mount, unmount } from "svelte";
import { expect, it } from "vitest";

import RawElementUsage from "./fixtures/raw-element-usage.svelte";

// The raw element as `elements.d.ts` types it: Svelte sets the properties and
// attaches `onyield-*` attributes as listeners for the `yield-*` events.
it("sets properties and attaches onyield-* listeners on the raw element", () => {
  const component = mount(RawElementUsage, { target: document.body });
  try {
    flushSync();
    const element = document.querySelector("yield-widget");
    if (!element) throw new Error("No <yield-widget> rendered");
    expect(element.apiKey).toBe("key");
    expect(element.appearance).toEqual({ colorScheme: "dark" });

    element.dispatchEvent(
      new CustomEvent("yield-chain-state", {
        detail: { selectedChainId: 10, chainIds: [1, 10] },
      })
    );
    flushSync();
    expect(element.querySelector("[slot='footer']")?.textContent).toContain(
      "10"
    );
  } finally {
    void unmount(component);
  }
});
