/**
 * The example hosts in `packages/examples`. Each depends on the workspace
 * package (`@stakekit/widget`: `workspace:*`), so it bundles the built
 * `dist`, except the CDN host, which loads `dist/yield-widget.js` from unpkg.
 */
import { join } from "node:path";

import { packageRoot } from "../paths.ts";

export const examplesRoot = join(packageRoot, "../examples");

/** The CDN URL of the packed `dist` directory the CDN host loads from. */
export const cdnDistUrl = "https://unpkg.com/@stakekit/widget@1/dist/";

/** The API key the hosts embed; the CDN host writes its own in the page. */
export const smokeApiKey = "smoke-test";

export type ExampleHost = {
  readonly label: string;
  readonly packageName: string;
  readonly directory: string;
  /** The API key the page sets. */
  readonly apiKey: string;
  /** Whether it imports the widget from npm, so it has a build to run. */
  readonly installsWidget: boolean;
  /**
   * What serves the built page: a static directory, or `next start` in the
   * host's directory.
   */
  readonly serve:
    | { readonly _tag: "Static"; readonly directory: string }
    | { readonly _tag: "Next" };
};

const host = (
  name: string,
  label: string,
  options: Pick<ExampleHost, "installsWidget" | "serve" | "apiKey">
): ExampleHost => ({
  label,
  packageName: `@stakekit/${name}`,
  directory: join(examplesRoot, name),
  ...options,
});

const staticOutput = (name: string, output: string) =>
  ({ _tag: "Static", directory: join(examplesRoot, name, output) }) as const;

export const exampleHosts: ReadonlyArray<ExampleHost> = [
  host("with-vite", "Vite and React (@stakekit/widget-react)", {
    apiKey: smokeApiKey,
    installsWidget: true,
    serve: staticOutput("with-vite", "dist"),
  }),
  host("with-nextjs", "Next.js", {
    apiKey: smokeApiKey,
    installsWidget: true,
    serve: { _tag: "Next" },
  }),
  host("with-svelte", "Vite and Svelte 5", {
    apiKey: smokeApiKey,
    installsWidget: true,
    serve: staticOutput("with-svelte", "dist"),
  }),
  host("with-vue", "Vite and Vue (@stakekit/widget-vue)", {
    apiKey: smokeApiKey,
    installsWidget: true,
    serve: staticOutput("with-vue", "dist"),
  }),
  host("with-angular", "Angular", {
    apiKey: smokeApiKey,
    installsWidget: true,
    serve: staticOutput("with-angular", "dist/browser"),
  }),
  host("with-html", "Plain HTML (bundled /define)", {
    apiKey: smokeApiKey,
    installsWidget: true,
    serve: staticOutput("with-html", "dist"),
  }),
  host("with-cdn", "CDN script", {
    apiKey: "__YOUR_API_KEY__",
    installsWidget: false,
    serve: staticOutput("with-cdn", "."),
  }),
];
