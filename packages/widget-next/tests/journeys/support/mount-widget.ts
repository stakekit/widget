/**
 * `mountWidget(config, options)`: the one way a journey mounts the Widget.
 * The Vitest project picks the adapter by resolving `#journey-adapter`
 * (`journeys-legacy`: `legacy/adapter.tsx`, `journeys-next`:
 * `next/adapter.ts`); the journey never knows which one runs.
 */
import { afterEach, onTestFinished } from "vitest";
import { type LocatorSelectors, utils } from "vitest/browser";

import { adapter } from "#journey-adapter";

import type { MountOptions, WidgetInstance } from "./adapter.ts";
import type { WidgetConfig, WidgetConfigChanges } from "./contract.ts";
import { it } from "./test-extend.ts";

/** Locators over the whole page: they reach popups and pierce open shadow roots. */
export type MountedWidget = WidgetInstance & LocatorSelectors;

const mounted = new Set<WidgetInstance>();

/**
 * Mounts the Widget with `config`; `apiKey` defaults to the test API key.
 * A Widget still mounted when its test ends is unmounted then.
 */
export const mountWidget = async (
  config: WidgetConfigChanges = {},
  options: MountOptions = {}
): Promise<MountedWidget> => {
  const instance = await adapter.mount(
    // A host sets each property it names; `apiKey` is required.
    { apiKey: import.meta.env.VITE_API_KEY, ...config } as WidgetConfig,
    options
  );
  mounted.add(instance);
  return {
    ...instance,
    unmount: async () => {
      mounted.delete(instance);
      await instance.unmount();
    },
    ...utils.getElementLocatorSelectors(document.body),
  };
};

afterEach(async () => {
  for (const instance of mounted) await instance.unmount();
  mounted.clear();
});

/**
 * Runs the Widget's animations until the test ends. The test waits for them
 * to stop: the page's emulated media outlives the test file, and a switch
 * still in flight as the next file starts would land in that file's mount.
 */
export const enableAnimations = () => {
  void adapter.setAnimations(true);
  onTestFinished(() => adapter.setAnimations(false));
};

/**
 * `it` for a journey the old Widget fails through a known bug (listed under
 * "Known legacy bugs" in issue 02): expected to fail on `journeys-legacy`,
 * run normally on `journeys-next`, which must pass it.
 */
export const legacyKnownBug = (_bug: string) =>
  adapter.name === "legacy" ? it.fails : it;
