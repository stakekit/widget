import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import type { Alias } from "vite";
import { defineConfig, type TestProjectConfiguration } from "vitest/config";

const react18 = fileURLToPath(
  new URL("react-18/node_modules", import.meta.url)
);

/**
 * Every test runs twice: against React 19 and, aliasing `react` and
 * `react-dom` to the `react-18` fixture's, against React 18. Browser tests (`*.browser.test.tsx`)
 * render into Chromium with the built `@stakekit/widget` element; server tests
 * (`*.server.test.tsx`) render to a string in Node. Build `@stakekit/widget`
 * first: it resolves to its `dist`.
 */
const reactVersions = {
  "19": [],
  "18": [
    { find: /^react(-dom)?(\/.*)?$/u, replacement: `${react18}/react$1$2` },
  ],
} satisfies Record<string, ReadonlyArray<Alias>>;

// Every host but the Vitest server resolves to nothing, so the widget's API
// calls never reach the network.
const chromium = playwright({
  launchOptions: {
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
    ],
  },
});

const projects = Object.entries(reactVersions).flatMap(
  ([version, alias]): ReadonlyArray<TestProjectConfiguration> => [
    {
      resolve: { alias },
      cacheDir: `node_modules/.vite/browser-react-${version}`,
      define: { __REACT_MAJOR__: JSON.stringify(version) },
      optimizeDeps: {
        include: ["react", "react-dom/client", "react/jsx-dev-runtime"],
      },
      test: {
        name: `browser-react-${version}`,
        include: ["tests/**/*.browser.test.tsx"],
        testTimeout: 20_000,
        browser: {
          enabled: true,
          headless: true,
          screenshotFailures: false,
          provider: chromium,
          instances: [{ browser: "chromium" }],
        },
      },
    },
    {
      resolve: { alias },
      define: { __REACT_MAJOR__: JSON.stringify(version) },
      test: {
        name: `server-react-${version}`,
        environment: "node",
        include: ["tests/**/*.server.test.tsx"],
      },
    },
  ]
);

export default defineConfig({ test: { projects } });
