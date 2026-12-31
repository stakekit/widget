/**
 * Images that load, through the `serveImages` command
 * (`vite/browser-commands.ts`): the test page resolves no host but the
 * Vitest server, so a journey that looks for an image serves its origin.
 */
import { onTestFinished } from "vitest";
import { commands } from "vitest/browser";

declare module "vitest/browser" {
  interface BrowserCommands {
    serveImages: (origins: ReadonlyArray<string>) => Promise<void>;
  }
}

/** Serves an image for every request to `origins` until the test ends. */
export const serveImagesFrom = async (...origins: ReadonlyArray<string>) => {
  await commands.serveImages(origins);
  onTestFinished(() => commands.serveImages([]));
};
