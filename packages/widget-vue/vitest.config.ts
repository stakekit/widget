import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

/** Imports a module in Node and returns what its `render()` resolves to. */
const renderOnServer: BrowserCommand<[modulePath: string]> = async (
  { project },
  modulePath
) => {
  const server = await project.import<{ render: () => Promise<string> }>(
    modulePath
  );
  return server.render();
};

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "browser",
          include: ["tests/**/*.browser.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            commands: { renderOnServer },
            // Every host but the Vitest server resolves to nothing, so the
            // widget's API calls fail fast instead of reaching the network.
            provider: playwright({
              launchOptions: {
                args: [
                  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
                ],
              },
            }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        // Server rendering, as Nuxt does it: no DOM, no custom elements.
        test: {
          name: "node",
          include: ["tests/**/*.node.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});
