import { svelte } from "@sveltejs/vite-plugin-svelte";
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

const serverTestPattern = "tests/**/*.server.test.ts";

export default defineConfig({
  plugins: [svelte()],
  test: {
    projects: [
      {
        // The component and the real `<yield-widget>` (the built
        // `@stakekit/widget`) in Chromium. Every host but the Vitest server
        // resolves to nothing, so the widget's API calls never reach the
        // network.
        extends: true,
        test: {
          name: "browser",
          include: ["tests/**/*.test.ts"],
          exclude: [serverTestPattern],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            commands: { renderOnServer },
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
        // A server render (SvelteKit's), in Node without a DOM.
        extends: true,
        test: {
          name: "server",
          include: [serverTestPattern],
          environment: "node",
        },
      },
    ],
  },
});
