/**
 * The page's emulated CSS media features, through the `emulateMedia` command
 * (`vite/journey-commands.ts`): each call sets every emulated feature, so
 * journeys and adapters set one feature through here and keep the others.
 */
import { commands } from "vitest/browser";

import type { EmulatedMedia } from "../../../vite/journey-commands.ts";

declare module "vitest/browser" {
  interface BrowserCommands {
    emulateMedia: (media: EmulatedMedia) => Promise<void>;
  }
}

let features: EmulatedMedia = {};

/** Emulates `name` as `value`; `""` drops the emulation. */
export const emulateMediaFeature = async <Name extends keyof EmulatedMedia>(
  name: Name,
  value: NonNullable<EmulatedMedia[Name]> | ""
): Promise<void> => {
  features = { ...features, [name]: value === "" ? undefined : value };
  await commands.emulateMedia(features);
};
