/**
 * Smoke-tests the built widget in the example hosts (`packages/examples`)
 * the way an app consumes it: checks that each host resolves
 * `@stakekit/widget` to the package's `dist` through its `exports`, builds
 * each host (its type check included), then loads each built page in
 * Chromium. (`check:package-types` installs the packed tarball, so `files`
 * is checked there.)
 *
 * Each page binds the widget's properties, listens to `yield-chain-state`,
 * fills the `footer` slot and calls `switchChain` and `openHelp`. Green means:
 * the frame renders; the properties read back; the host received
 * `yield-chain-state` from its `externalProviders` wallet and filled its
 * network picker; picking a network called `switchChain`, which answered with
 * `yield-chain-state`; the footer button is slotted, shows and calls
 * `openHelp`, which opens the help dialog and reports "Help modal opened" as
 * `yield-track`; and no page error, console error, `yield-config-error`,
 * `yield-error` or unmocked request happened. API calls are answered from the
 * widget's MSW fixtures (`tests/mocks`); the CDN host's unpkg URL is answered
 * from `dist`.
 *
 * Run via `mise run test:smoke`, which builds `dist` first (`build:widget`);
 * this script does not rebuild it.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { access, readFile, realpath, rm, stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { extname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";

import { defineNetworkFixture } from "@msw/playwright";
import { HttpResponse, http } from "msw";
import { type Browser, chromium } from "playwright";
import { runnerImport } from "vite";

import type {
  YieldWidgetElement,
  YieldWidgetEventMap,
} from "../../src/public-api/element.ts";
import type * as ApiRoutes from "../../tests/mocks/api-routes.ts";
import type * as MockHandlers from "../../tests/mocks/handlers.ts";
import { packageRoot, repositoryRoot } from "../paths.ts";
import {
  cdnDistUrl,
  type ExampleHost,
  examplesRoot,
  exampleHosts,
  smokeApiKey,
} from "./example-hosts.ts";

const distDirectory = join(packageRoot, "dist");

const contentTypes: Readonly<Record<string, string>> = {
  ".css": "text/css",
  ".html": "text/html",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".woff2": "font/woff2",
};

const contentTypeOf = (file: string) =>
  contentTypes[extname(file)] ?? "application/octet-stream";

const isFile = (path: string) =>
  stat(path).then(
    (stats) => stats.isFile(),
    () => false
  );

const log = (message: string) => {
  console.log(`[smoke] ${message}`);
};

const prefixOutput = (stream: Readable, label: string) => {
  createInterface({ input: stream, crlfDelay: Infinity }).on("line", (line) => {
    if (line.trim()) console.log(`[${label}] ${line}`);
  });
};

const buildEnv = {
  ...process.env,
  VITE_API_KEY: smokeApiKey,
  NEXT_PUBLIC_API_KEY: smokeApiKey,
  NEXT_TELEMETRY_DISABLED: "1",
  NG_CLI_ANALYTICS: "false",
};

const assertBuiltWidget = async () => {
  for (const path of ["dist/yield-widget.js", "dist/types/index.d.ts"]) {
    try {
      await access(join(packageRoot, path));
    } catch {
      throw new Error(
        `Built widget is missing ${path}. Run \`mise run build:widget\` first.`
      );
    }
  }
};

// The hosts must bundle the built `dist`, never the source.
const assertHostsResolveBuiltWidget = async () => {
  const builtDist = `${await realpath(distDirectory)}${sep}`;
  for (const host of exampleHosts.filter((each) => each.installsWidget)) {
    const requireFromHost = createRequire(join(host.directory, "package.json"));
    for (const specifier of ["@stakekit/widget", "@stakekit/widget/define"]) {
      const resolved = await realpath(requireFromHost.resolve(specifier));
      if (!resolved.startsWith(builtDist)) {
        throw new Error(
          `${host.label} resolves ${specifier} to ${resolved}, not the built widget`
        );
      }
    }
    log(`${host.label} resolves @stakekit/widget to the built widget`);
  }
};

const runBuild = async (host: ExampleHost) => {
  const label = `${host.label} build`;
  const child = spawn("pnpm", ["--filter", host.packageName, "run", "build"], {
    cwd: repositoryRoot,
    env: buildEnv,
    stdio: ["ignore", "pipe", "pipe"],
  });
  prefixOutput(child.stdout, label);
  prefixOutput(child.stderr, label);
  const [code] = await once(child, "close");
  if (code !== 0) throw new Error(`${label} failed with exit code ${code}`);
};

// Every build runs to its end before a failure is reported, so one run names
// every failing host.
const buildHosts = async () => {
  // Angular caches build output across runs; start clean so it bundles this
  // run's build of the widget.
  await rm(join(examplesRoot, "with-angular/.angular"), {
    force: true,
    recursive: true,
  });
  const results = await Promise.allSettled(
    exampleHosts.filter((host) => host.installsWidget).map(runBuild)
  );
  const failures = results.flatMap((result) =>
    result.status === "rejected" ? [String(result.reason)] : []
  );
  if (failures.length > 0) throw new Error(failures.join("\n"));
};

type RunningHost = {
  readonly url: string;
  readonly stop: () => Promise<void>;
};

const listen = async (server: Server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The server did not bind a TCP port");
  }
  return `http://127.0.0.1:${address.port}`;
};

// A built single-page app: files as they are, every other path its
// `index.html`.
const serveStatic = async (root: string): Promise<RunningHost> => {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const requested = resolve(root, `.${decodeURIComponent(pathname)}`);
    const inside = requested === root || requested.startsWith(`${root}${sep}`);
    void (async () => {
      const file =
        inside && (await isFile(requested))
          ? requested
          : join(root, "index.html");
      const body = await readFile(file);
      response.writeHead(200, { "content-type": contentTypeOf(file) });
      response.end(body);
    })().catch((error: unknown) => {
      response.writeHead(500);
      response.end(String(error));
    });
  });
  const url = await listen(server);
  return {
    url,
    stop: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
};

const delay = (ms: number) => {
  const { promise, resolve: done } = Promise.withResolvers<void>();
  setTimeout(done, ms);
  return promise;
};

const freePort = async () => {
  const server = createServer();
  const url = await listen(server);
  server.close();
  await once(server, "close");
  return Number(new URL(url).port);
};

const startNext = async (host: ExampleHost): Promise<RunningHost> => {
  const port = await freePort();
  const next = createRequire(join(host.directory, "package.json")).resolve(
    "next/dist/bin/next"
  );
  const child: ChildProcess = spawn(
    process.execPath,
    [next, "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { cwd: host.directory, env: buildEnv, stdio: ["ignore", "pipe", "pipe"] }
  );
  if (child.stdout) prefixOutput(child.stdout, host.label);
  if (child.stderr) prefixOutput(child.stderr, host.label);
  const exited = once(child, "exit");
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill("SIGTERM");
    await exited;
  };
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`${host.label} exited with code ${child.exitCode}`);
    }
    const ready = await fetch(url).then(
      (response) => response.ok,
      () => false
    );
    if (ready) return { url, stop };
    await delay(250);
  }
  await stop();
  throw new Error(`${host.label} did not answer at ${url} within 60 s`);
};

/** Polls `read` until it returns `expected` or `timeout` passes. */
const eventually = async <A>(
  description: string,
  read: () => A | Promise<A>,
  expected: A,
  timeout = 15_000
) => {
  const deadline = Date.now() + timeout;
  let actual = await read();
  while (JSON.stringify(actual) !== JSON.stringify(expected)) {
    if (Date.now() > deadline) {
      throw new Error(
        `${description}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`
      );
    }
    await delay(100);
    actual = await read();
  }
};

type RecordedEvent = {
  [Type in keyof YieldWidgetEventMap]: {
    readonly type: Type;
    readonly detail: YieldWidgetEventMap[Type]["detail"];
  };
}[keyof YieldWidgetEventMap];

// Hands every `yield-*` event the element dispatches (they bubble and cross
// the shadow root) to `recordYieldWidgetEvent`, before the page's own
// scripts run.
const recordWidgetEvents = () => {
  for (const type of [
    "yield-chain-state",
    "yield-config-error",
    "yield-config-warning",
    "yield-done",
    "yield-error",
    "yield-mount-animation-complete",
    "yield-page-view",
    "yield-track",
  ] satisfies ReadonlyArray<keyof YieldWidgetEventMap>) {
    document.addEventListener(type, (event) => {
      const record: unknown = Reflect.get(window, "recordYieldWidgetEvent");
      if (typeof record === "function") {
        record({
          type,
          detail: event instanceof CustomEvent ? event.detail : null,
        });
      }
    });
  }
};

// The CDN host's script and its chunks, from `dist`, with the CORS header a
// module script from another origin needs.
const answerCdnRequest = async (url: string) => {
  const file = resolve(
    distDirectory,
    decodeURIComponent(
      new URL(url).pathname.slice(new URL(cdnDistUrl).pathname.length)
    )
  );
  if (!file.startsWith(`${distDirectory}${sep}`) || !(await isFile(file))) {
    return { status: 404, body: `Not in dist: ${url}` };
  }
  return {
    status: 200,
    contentType: contentTypeOf(file),
    headers: { "access-control-allow-origin": "*" },
    body: await readFile(file),
  };
};

type GetMockHandlers = typeof MockHandlers.getHandlers;

/**
 * The widget's MSW fixtures, loaded through Vite in production mode, so
 * `import.meta.env` resolves the API URLs as the package build did. The API
 * enables the networks the hosts' wallets offer (Ethereum and Optimism): the
 * Widget reports only chains the API enables in `yield-chain-state`.
 */
const loadMockHandlers = async (): Promise<GetMockHandlers> => {
  const options = {
    configFile: false,
    root: packageRoot,
    mode: "production",
    logLevel: "error",
  } as const;
  const [{ module: handlers }, { module: routes }] = await Promise.all([
    runnerImport<typeof MockHandlers>(
      join(packageRoot, "tests/mocks/handlers.ts"),
      options
    ),
    runnerImport<typeof ApiRoutes>(
      join(packageRoot, "tests/mocks/api-routes.ts"),
      options
    ),
  ]);
  const hostNetworks = http.get(routes.yieldApiRoute("/v1/networks"), () =>
    HttpResponse.json([{ id: "ethereum" }, { id: "optimism" }])
  );
  return (appOrigin) => [hostNetworks, ...handlers.getHandlers(appOrigin)];
};

const checkHost = async (
  browser: Browser,
  getMockHandlers: GetMockHandlers,
  host: ExampleHost,
  url: string
): Promise<ReadonlyArray<string>> => {
  const failures: Array<string> = [];
  const events: Array<RecordedEvent> = [];
  const context = await browser.newContext();
  try {
    const origin = new URL(url).origin;
    // Registered first, so it runs last. HTTP never goes unhandled: the
    // fixtures' catch-all answers an unmocked request with 500, and lets the
    // host's own assets through.
    await defineNetworkFixture({
      context,
      handlers: getMockHandlers(() => origin),
      skipAssetRequests: false,
    }).enable();
    await context.route(`${cdnDistUrl}**`, async (route) => {
      await route.fulfill(await answerCdnRequest(route.request().url()));
    });
    await context.exposeFunction(
      "recordYieldWidgetEvent",
      (event: RecordedEvent) => {
        events.push(event);
      }
    );
    await context.addInitScript(recordWidgetEvents);
    const page = await context.newPage();
    page.on("response", (response) => {
      if (response.status() === 500) {
        failures.push(
          `unmocked request: ${response.request().method()} ${response.url()}`
        );
      }
    });
    page.on("pageerror", (error) => {
      failures.push(`page error: ${error.stack ?? error.message}`);
    });
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const { url: source, lineNumber } = message.location();
      failures.push(
        `console error: ${message.text()}${source ? ` (${source}:${lineNumber})` : ""}`
      );
    });

    await page.goto(url, { waitUntil: "load" });
    const widget = page.locator("yield-widget");

    // The frame renders.
    await page
      .locator("yield-widget [part='frame']")
      .waitFor({ state: "visible", timeout: 30_000 });

    // The properties the host bound read back.
    await eventually(
      "properties",
      () =>
        widget.evaluate((element: YieldWidgetElement) => ({
          apiKey: element.apiKey,
          layout: element.layout,
          colorScheme: element.appearance?.colorScheme,
        })),
      { apiKey: host.apiKey, layout: "dashboard", colorScheme: "dark" }
    );

    // The host's `yield-chain-state` listener filled its network picker from
    // the wallet it set as `externalProviders`.
    const networks = page.getByLabel("Wallet network");
    await eventually(
      "the host's network picker after yield-chain-state",
      () =>
        networks.evaluate((select) =>
          select instanceof HTMLSelectElement
            ? {
                options: [...select.options].map((option) => option.value),
                value: select.value,
              }
            : null
        ),
      { options: ["1", "10"], value: "1" }
    );

    await eventually(
      "yield-track after wallet connection",
      () => {
        for (const event of events) {
          if (
            event.type === "yield-track" &&
            event.detail.event === "Connected wallet"
          ) {
            return event.detail.properties.address.toLowerCase();
          }
        }
        return undefined;
      },
      "0xd8da6bf26964af9d7eed9e03e53415d37aa96045"
    );

    // Picking a network calls `switchChain`, which answers with
    // `yield-chain-state`.
    await networks.selectOption("10");
    await eventually(
      "yield-chain-state after switchChain(10)",
      () =>
        events.findLast((event) => event.type === "yield-chain-state")?.detail,
      { selectedChainId: 10, chainIds: [1, 10] }
    );

    // The footer slot shows the host's button, which calls `openHelp`.
    await eventually(
      "footer slot",
      () =>
        widget.evaluate((element) =>
          [
            ...(element.shadowRoot
              ?.querySelector<HTMLSlotElement>("slot[name='footer']")
              ?.assignedElements() ?? []),
          ].map((assigned) => assigned.textContent.trim())
        ),
      ["Contact support"]
    );
    await page.getByRole("button", { name: "Contact support" }).click();

    // `openHelp("getInTouch")` opens the help dialog inside the shadow root
    // and reports it as `yield-track`.
    await page
      .getByRole("dialog", { name: "Need help?" })
      .waitFor({ state: "visible", timeout: 10_000 });
    await eventually(
      "yield-track after openHelp",
      () =>
        events.findLast(
          (event) =>
            event.type === "yield-track" &&
            event.detail.event === "Help modal opened"
        )?.detail,
      { event: "Help modal opened", properties: { modal: "Need help?" } }
    );

    // Late errors surface before the page closes.
    await delay(500);
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  } finally {
    await context.close();
  }
  for (const event of events) {
    if (event.type === "yield-config-error" || event.type === "yield-error") {
      failures.push(`${event.type}: ${JSON.stringify(event.detail)}`);
    }
  }
  return failures;
};

const main = async () => {
  await assertBuiltWidget();
  await assertHostsResolveBuiltWidget();
  await buildHosts();

  const getMockHandlers = await loadMockHandlers();
  const browser = await chromium.launch();
  const failed: Array<string> = [];
  try {
    for (const host of exampleHosts) {
      const running =
        host.serve._tag === "Static"
          ? await serveStatic(host.serve.directory)
          : await startNext(host);
      try {
        const failures = await checkHost(
          browser,
          getMockHandlers,
          host,
          running.url
        );
        if (failures.length === 0) {
          log(`PASS ${host.label}`);
        } else {
          failed.push(`${host.label}:\n  ${failures.join("\n  ")}`);
          log(`FAIL ${host.label}`);
        }
      } finally {
        await running.stop();
      }
    }
  } finally {
    await browser.close();
  }
  if (failed.length > 0) throw new Error(failed.join("\n"));
};

try {
  await main();
} catch (error) {
  console.error(
    `[smoke] FAIL ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
}
