/**
 * The page's emulated CSS media features. Chromium's
 * `Emulation.setEmulatedMedia` replaces every emulated feature on each call,
 * so journeys and adapters set one feature through here and keep the others.
 */
import { cdp } from "vitest/browser";

type MediaFeature = "prefers-color-scheme" | "prefers-reduced-motion";

const features = new Map<MediaFeature, string>();

/** Emulates `name` as `value`; `""` drops the emulation. */
export const emulateMediaFeature = async (
  name: MediaFeature,
  value: string
): Promise<void> => {
  if (value === "") features.delete(name);
  else features.set(name, value);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [...features].map(([feature, featureValue]) => ({
      name: feature,
      value: featureValue,
    })),
  });
};
