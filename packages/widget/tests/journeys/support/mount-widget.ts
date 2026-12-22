/**
 * `mountWidget(config, options)`: the one way a journey mounts the Widget.
 * It creates `<yield-widget>` and sets its properties through
 * `mountYieldWidget`, as a host does.
 */
import { afterEach, onTestFinished } from "vitest";
import { type LocatorSelectors, utils } from "vitest/browser";

import type { HostInput } from "../../../src/services/config/host-configuration.ts";
import { wagmiStorageKey } from "../../../src/services/wallet/internal/platform/wallet-storage.ts";
import { emulateMediaFeature } from "../../support/emulated-media.ts";
import { mountYieldWidget } from "../../support/mount-yield-widget.ts";
import type { WidgetConfigChanges } from "./contract.ts";
import type { MountOptions, WidgetInstance } from "./widget-instance.ts";

/** Locators over the whole page: they reach popups and pierce open shadow roots. */
export type MountedWidget = WidgetInstance & LocatorSelectors;

const mounted = new Set<WidgetInstance>();

/**
 * Tests skip the Widget's animations: every motion token and every
 * script-driven animation (`DisplayPreferences.reducedMotion`) follows
 * `prefers-reduced-motion`, so the page emulates `reduce` until a test
 * enables animations.
 */
let animations = false;

const applyMotion = () =>
  emulateMediaFeature("prefers-reduced-motion", animations ? "" : "reduce");

const setAnimations = (enabled: boolean) => {
  animations = enabled;
  return applyMotion();
};

/**
 * Mounts the Widget with `config`; `apiKey` defaults to the test API key.
 * A Widget still mounted when its test ends is unmounted then.
 */
export const mountWidget = async (
  config: WidgetConfigChanges = {},
  options: MountOptions = {}
): Promise<MountedWidget> => {
  await applyMotion();
  const instance: WidgetInstance = await mountYieldWidget(
    // A host sets each property it names; `apiKey` is required.
    { apiKey: import.meta.env.VITE_API_KEY, ...config } as HostInput,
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
  // The wallet a test connected or disconnected is not the next one's.
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(wagmiStorageKey)) localStorage.removeItem(key);
  }
});

/**
 * Runs the Widget's animations until the test ends. The test waits for them
 * to stop: the page's emulated media outlives the test file, and a switch
 * still in flight as the next file starts would land in that file's mount.
 */
export const enableAnimations = () => {
  void setAnimations(true);
  onTestFinished(() => setAnimations(false));
};
