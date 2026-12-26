/**
 * Browser commands the browser tests and journeys run on the server
 * (`commands` in `vitest/browser`).
 */
import type {} from "@vitest/browser-playwright";
import type { BrowserCommand } from "vitest/node";

/** The CSS media features a test emulates; a missing one is not emulated. */
export type EmulatedMedia = Readonly<{
  "forced-colors"?: "active" | undefined;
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
    forcedColors: media["forced-colors"] ?? null,
    colorScheme: media["prefers-color-scheme"] ?? null,
    reducedMotion: media["prefers-reduced-motion"] ?? null,
  });
};

/** A transparent 1×1 PNG: an image that loads. */
const loadedImage = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);

/**
 * Answers every request to `origins` (such as `https://token-icons.example`)
 * with an image that loads, until called again with none. The test page
 * resolves no host but the Vitest server, so images elsewhere fail, and
 * an avatar shows its fallback instead of the image a test looks for.
 */
export const serveImages: BrowserCommand<
  [origins: ReadonlyArray<string>]
> = async (context, origins) => {
  if (context.provider.name !== "playwright") {
    throw new Error(
      `serveImages needs Playwright, not ${context.provider.name}`
    );
  }
  await context.page.unroute(servesImages);
  if (origins.length === 0) return;
  servedOrigins = new Set(origins);
  await context.page.route(servesImages, (route) =>
    route.fulfill({ body: loadedImage, contentType: "image/png" })
  );
};

let servedOrigins: ReadonlySet<string> = new Set();

const servesImages = (url: URL) => servedOrigins.has(url.origin);
