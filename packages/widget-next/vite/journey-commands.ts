/**
 * Browser commands the journeys run on the server (`commands` in
 * `vitest/browser`).
 */
import type {} from "@vitest/browser-playwright";
import type { BrowserCommand } from "vitest/node";

/** The CSS media features a journey emulates; a missing one is not emulated. */
export type EmulatedMedia = Readonly<{
  "prefers-color-scheme"?: "dark" | "light" | undefined;
  "prefers-reduced-motion"?: "reduce" | undefined;
}>;

/**
 * Emulates `media` on the test page through Playwright's own session.
 *
 * Not through `cdp()`: each test file opens its own CDP session on the page
 * and none closes, so an emulation an earlier file's session set could still
 * hold when a later file's session cleared it, and a journey started under
 * reduced motion it had turned off.
 */
export const emulateMedia: BrowserCommand<[media: EmulatedMedia]> = async (
  context,
  media
) => {
  if (context.provider.name !== "playwright") {
    throw new Error(
      `emulateMedia needs Playwright, not ${context.provider.name}`
    );
  }
  await context.page.emulateMedia({
    colorScheme: media["prefers-color-scheme"] ?? null,
    reducedMotion: media["prefers-reduced-motion"] ?? null,
  });
};
