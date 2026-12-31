import { afterAll, test as base, describe, expect } from "@effect/vitest";

import { server } from "../mocks/server.ts";
import { makeFixtureMethods } from "./effect-test.ts";

let isServerStarted = false;

const test = base.extend<{ worker: typeof server }>({
  worker: [
    // oxlint-disable-next-line eslint/no-empty-pattern -- Vitest fixtures require object destructuring here.
    async ({}, use) => {
      if (!isServerStarted) {
        server.listen({ onUnhandledFrame: "error" });
        isServerStarted = true;
      }

      await use(server);

      server.resetHandlers();
    },
    {
      auto: true,
    },
  ],
});

afterAll(() => {
  if (isServerStarted) {
    server.close();
    isServerStarted = false;
  }
});

export const it = makeFixtureMethods(test);

export { describe, expect };
