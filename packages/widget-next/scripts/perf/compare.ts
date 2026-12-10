/**
 * `mise run perf:compare` (spec §8): the old widget against `widget-next` on
 * the same MSW fixtures (`scenario.ts`), in Chromium with 4× CPU throttling,
 * each measure over 10 runs, in two passes on the same builds; writes
 * `PERF.md`. The task builds both packages first (`build:widget`,
 * `build:widget-next`); this script serves their `dist`.
 *
 * Earn, the amount field, the picker and the stake flows run in each
 * widget's playground build (`dist/website`). Mount/remove cycles run on a
 * bare host page per widget (the old `renderSKWidget` bundle, the new
 * `/define` entry), since the old playground cannot remove its widget. Timings
 * come from `page-probe.ts`; heap and detached roots from the DevTools
 * Protocol after forced garbage collection. A measure the widget cannot run
 * yet (no Earn page) is reported as not yet measurable.
 *
 * Options: `--label <checkpoint>` (default "after the Design System"),
 * `--runs <n>` (default 10), `--passes <n>` (default 2), `--measure <group>`
 * (repeatable: `earnReady`, `typing`, `picker`, `stakeFlows`, `mountRemove`;
 * default all; the run's section then holds only those groups' rows) and
 * `--dry-run` (logs the samples, leaves `PERF.md` alone).
 */
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { loadavg } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

import { defineNetworkFixture } from "@msw/playwright";
import {
  type Browser,
  type BrowserContext,
  type CDPSession,
  chromium,
  type Page,
} from "playwright";
import { runnerImport } from "vite";

import { baseConfig } from "../../vite/vite.config.base.ts";
import { legacyPackageRoot, packageRoot } from "../paths.ts";
import { type Condition, installPageProbe } from "./page-probe.ts";
import {
  type MeasureId,
  measures,
  renderRun,
  type Samples,
  updatePerfReport,
  type WidgetId,
  widgetNames,
} from "./report.ts";
import type * as Scenario from "./scenario.ts";

const cpuThrottling = 4;
const conditionTimeoutMs = 30_000;

/** The API both widgets call; the scenario's handlers answer these URLs. */
const api = {
  apiKey: "perf-api-key",
  baseUrl: "https://api.stakek.it/",
  yieldsApiUrl: "https://api.yield.xyz/",
  borrowApiUrl: "https://borrow.yield.xyz/",
} as const;

declare global {
  interface Window {
    /** The bare host page's controls (`hostPage`). */
    perfHost: { mount: () => Promise<void>; remove: () => void };
  }
}

const log = (message: string) => {
  console.log(`[perf] ${message}`);
};

type Widget = {
  readonly id: WidgetId;
  /** The playground build. */
  readonly website: string;
  /** The package build the bare host page loads. */
  readonly packageDirectory: string;
  /** The playground link for a compact Earn with or without the scripted wallet. */
  readonly playgroundSearch: (wallet: "builtin" | "scripted") => string;
  /** Sets the playground's connection settings before it starts. */
  readonly connectionScript: string;
  /** The bare host page: `window.perfHost.mount()` and `.remove()`. */
  readonly hostPage: string;
};

const playgroundLink = (setup: object) =>
  `?playground=${encodeURIComponent(JSON.stringify(setup))}`;

const connectionScript = (storageKey: string, settings: object) =>
  `localStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(JSON.stringify(settings))});`;

/**
 * `mount()` resolves on the widget's mount animation completing; `remove()`
 * drops every reference the page holds to it.
 */
const hostPage = ({
  head,
  script,
}: {
  readonly head: string;
  readonly script: string;
}) => `<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" />${head}</head>
  <body>
    <div id="host"></div>
    <script type="module">
      const host = document.getElementById("host");
      const props = ${JSON.stringify({ ...api, layout: "compact", appearance: { colorScheme: "dark" } })};
      ${script}
    </script>
  </body>
</html>`;

const widgets: ReadonlyArray<Widget> = [
  {
    id: "legacy",
    website: join(legacyPackageRoot, "dist/website"),
    packageDirectory: join(legacyPackageRoot, "dist/bundle"),
    playgroundSearch: (wallet) => playgroundLink({ layout: "compact", wallet }),
    connectionScript: connectionScript("sk-playground:connection", {
      apiKey: api.apiKey,
      apiUrl: api.baseUrl,
      yieldsApiUrl: api.yieldsApiUrl,
      borrowApiUrl: api.borrowApiUrl,
    }),
    hostPage: hostPage({
      head: `<link rel="stylesheet" href="/__perf/package/index.bundle.css" />`,
      script: `
      import { renderSKWidget } from "/__perf/package/index.bundle.js";
      let current;
      window.perfHost = {
        mount: () => {
          const { promise, resolve } = Promise.withResolvers();
          const container = document.createElement("div");
          host.append(container);
          const widget = renderSKWidget({
            ...props,
            container,
            onMountAnimationComplete: () => resolve(),
          });
          current = () => {
            widget.unmount();
            container.remove();
          };
          return promise;
        },
        remove: () => {
          current();
          current = undefined;
        },
      };`,
    }),
  },
  {
    id: "next",
    website: join(packageRoot, "dist/website"),
    packageDirectory: join(packageRoot, "dist"),
    playgroundSearch: (wallet) =>
      playgroundLink({
        wallet,
        configuration: {
          layout: "compact",
          appearance: { colorScheme: "dark" },
        },
        footerSlot: false,
        chainPickerSlot: false,
      }),
    connectionScript: connectionScript(
      "sk-widget-next-playground:connection",
      api
    ),
    hostPage: hostPage({
      head: "",
      script: `
      import "/__perf/package/yield-widget.js";
      let current;
      window.perfHost = {
        mount: () => {
          const { promise, resolve } = Promise.withResolvers();
          const widget = document.createElement("yield-widget");
          Object.assign(widget, props);
          widget.addEventListener(
            "yield-mount-animation-complete",
            () => resolve(),
            { once: true }
          );
          host.append(widget);
          current = widget;
          return promise;
        },
        remove: () => {
          current.remove();
          current = undefined;
        },
      };`,
    }),
  },
];

const contentTypes: Readonly<Record<string, string>> = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

const fileIn = async (root: string, pathname: string) => {
  const file = resolve(root, `.${decodeURIComponent(pathname)}`);
  const inside = file.startsWith(`${root}${sep}`);
  const isFile = await stat(file).then(
    (stats) => stats.isFile(),
    () => false
  );
  return inside && isFile ? file : undefined;
};

/**
 * Serves a widget: its playground build at `/` (every unknown path is the
 * playground page), its package build under `/__perf/package/` and the bare
 * host page at `/__perf/host.html`.
 */
const serveWidget = async (widget: Widget) => {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    void (async () => {
      if (pathname === "/__perf/host.html") {
        response.writeHead(200, { "content-type": "text/html" });
        response.end(widget.hostPage);
        return;
      }
      const packagePrefix = "/__perf/package/";
      const file = pathname.startsWith(packagePrefix)
        ? await fileIn(
            widget.packageDirectory,
            pathname.slice(packagePrefix.length - 1)
          )
        : ((await fileIn(widget.website, pathname)) ??
          join(widget.website, "index.html"));
      if (file === undefined) {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, {
        "content-type":
          contentTypes[extname(file)] ?? "application/octet-stream",
      });
      response.end(await readFile(file));
    })().catch((error: unknown) => {
      response.writeHead(500);
      response.end(String(error));
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The server did not bind a TCP port");
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    stop: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
};

const assertBuilt = async (widget: Widget) => {
  for (const directory of [widget.website, widget.packageDirectory]) {
    if (
      !(await stat(directory).then(
        (stats) => stats.isDirectory(),
        () => false
      ))
    ) {
      throw new Error(
        `${directory} is missing. Run \`mise run perf:compare\`, which builds both packages first.`
      );
    }
  }
};

/** What the measures read from the scenario. */
type ScenarioModule = {
  readonly getPerfHandlers: typeof Scenario.getPerfHandlers;
  readonly usdOfEth: typeof Scenario.usdOfEth;
  readonly pickerFilter: typeof Scenario.pickerFilter;
  readonly pickerFilterMatches: typeof Scenario.pickerFilterMatches;
};

/**
 * The scenario through Vite, with the API URLs the widgets are given, so the
 * fixtures answer them whatever the `.env` files say.
 */
const loadScenario = async (): Promise<ScenarioModule> => {
  process.env.VITE_API_URL = api.baseUrl;
  process.env.VITE_YIELDS_API_URL = api.yieldsApiUrl;
  process.env.VITE_BORROW_API_URL = api.borrowApiUrl;
  const { module } = await runnerImport<ScenarioModule>(
    join(packageRoot, "scripts/perf/scenario.ts"),
    {
      configFile: false,
      root: packageRoot,
      mode: "production",
      logLevel: "error",
      resolve: baseConfig.resolve,
    }
  );
  return module;
};

type Session = {
  readonly page: Page;
  readonly cdp: CDPSession;
  readonly close: () => Promise<void>;
};

/** A fresh page on `url`, throttled, with the probe and the fixtures. */
const openPage = async (
  browser: Browser,
  scenario: ScenarioModule,
  widget: Widget,
  origin: string,
  path: string,
  /**
   * The probe's conditions timed from navigation start; none installs no
   * probe, whose observers would keep removed widgets alive.
   */
  armed?: ReadonlyArray<readonly [string, Condition]>
): Promise<Session> => {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1280, height: 1000 },
    locale: "en-US",
    colorScheme: "dark",
    reducedMotion: "no-preference",
  });
  try {
    await defineNetworkFixture({
      context,
      handlers: scenario.getPerfHandlers(() => origin),
      skipAssetRequests: false,
    }).enable();
    await context.addInitScript({ content: widget.connectionScript });
    if (armed !== undefined) {
      // tsx compiles `installPageProbe` keeping function names through a
      // `__name` helper the page does not have.
      await context.addInitScript({
        content: "globalThis.__name ??= (target) => target;",
      });
      await context.addInitScript(installPageProbe, armed);
    }
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      log(`${widgetNames[widget.id]} page error: ${error.message}`);
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuThrottling });
    await page.goto(`${origin}${path}`);
    return { page, cdp, close: () => context.close() };
  } catch (error) {
    await context.close();
    throw error;
  }
};

const settled = (page: Page, name: string) =>
  page.evaluate(([key, timeout]) => window.perfProbe.settled(key, timeout), [
    name,
    conditionTimeoutMs,
  ] as const);

const arm = (page: Page, name: string, condition: Condition) =>
  page.evaluate(([key, value]) => window.perfProbe.arm(key, value), [
    name,
    condition,
  ] as const);

const lastInput = (page: Page) =>
  page.evaluate(() => window.perfProbe.lastInput());

/**
 * Used JS and DOM heap after two forced collections, in bytes. The
 * inspector's console entries go first: they keep what the page logged alive.
 */
const heapAfterGc = async (cdp: CDPSession) => {
  await cdp.send("Runtime.discardConsoleEntries");
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const usage = await cdp.send("Runtime.getHeapUsage");
  return usage.usedSize + (usage.embedderHeapUsedSize ?? 0);
};

/** Widget roots (`[data-sk-root]`) still in the heap but out of the document. */
const detachedRoots = async (cdp: CDPSession) => {
  const objectGroup = "perf-detached-roots";
  try {
    await cdp.send("HeapProfiler.collectGarbage");
    const prototype = await cdp.send("Runtime.evaluate", {
      expression: "HTMLElement.prototype",
      objectGroup,
    });
    const prototypeObjectId = prototype.result.objectId;
    if (prototypeObjectId === undefined) {
      throw new Error("HTMLElement.prototype has no object id");
    }
    const elements = await cdp.send("Runtime.queryObjects", {
      prototypeObjectId,
      objectGroup,
    });
    const objectId = elements.objects.objectId;
    if (objectId === undefined) throw new Error("queryObjects returned none");
    const count = await cdp.send("Runtime.callFunctionOn", {
      objectId,
      functionDeclaration:
        // The prototypes in the chain throw on their accessors.
        "function () { return this.filter((element) => { try { return !element.isConnected && element.hasAttribute('data-sk-root'); } catch { return false; } }).length; }",
      returnByValue: true,
      objectGroup,
    });
    return Number(count.result.value);
  } finally {
    await cdp.send("Runtime.releaseObjectGroup", { objectGroup });
  }
};

/** What one run of a measure group gives; missing measures were not reached. */
type RunValues = Partial<Record<MeasureId, number>>;

type Measurement = {
  readonly measures: ReadonlyArray<MeasureId>;
  readonly run: (
    browser: Browser,
    scenario: ScenarioModule,
    widget: Widget,
    origin: string
  ) => Promise<RunValues>;
};

/**
 * Earn ready without a wallet: navigation start until Earn's call-to-action
 * is enabled with a token preselected; and the frame's mount: its first size
 * until its height last changed.
 */
const earnReady: Measurement = {
  measures: ["earnReady", "frameSettle"],
  run: async (browser, scenario, widget, origin) => {
    const session = await openPage(
      browser,
      scenario,
      widget,
      origin,
      `/${widget.playgroundSearch("builtin")}`,
      [["earn", { _tag: "EarnReady" }]]
    );
    try {
      const ready = await settled(session.page, "earn");
      // Long enough for the frame's height animation to end.
      await session.page.waitForTimeout(2000);
      const heights = await session.page.evaluate(() =>
        window.perfProbe.frameHeights()
      );
      const first = heights[0];
      const last = heights.at(-1);
      return {
        earnReady: ready,
        ...(first && last ? { frameSettle: last[0] - first[0] } : {}),
      };
    } finally {
      await session.close();
    }
  },
};

/** Opens a compact Earn with the scripted wallet, ready for an amount. */
const openWalletEarn = async (
  browser: Browser,
  scenario: ScenarioModule,
  widget: Widget,
  origin: string
) => {
  const session = await openPage(
    browser,
    scenario,
    widget,
    origin,
    `/${widget.playgroundSearch("scripted")}`,
    [["earn", { _tag: "EarnReadyWithWallet" }]]
  );
  try {
    await settled(session.page, "earn");
    return session;
  } catch (error) {
    await session.close();
    throw error;
  }
};

const typedAmount = "1234567890";

/** Each keystroke's keydown until the amount and its USD value show. */
const amountTyping: Measurement = {
  measures: ["amountTyping"],
  run: async (browser, scenario, widget, origin) => {
    const session = await openWalletEarn(browser, scenario, widget, origin);
    try {
      await session.page.getByTestId("number-input").click();
      const latencies: Array<number> = [];
      for (let index = 1; index <= typedAmount.length; index += 1) {
        const digits = typedAmount.slice(0, index);
        const name = `amount-${index}`;
        await arm(session.page, name, {
          _tag: "Amount",
          digits,
          usd: scenario.usdOfEth(digits),
        });
        await session.page.keyboard.press(digits.at(-1) ?? "");
        const shown = await settled(session.page, name);
        latencies.push(shown - (await lastInput(session.page)));
      }
      return { amountTyping: Math.max(...latencies) };
    } finally {
      await session.close();
    }
  },
};

/** The token picker's click until its first row shows; the filter's last keystroke until the list matches. */
const picker: Measurement = {
  measures: ["pickerOpen", "pickerFilter"],
  run: async (browser, scenario, widget, origin) => {
    const session = await openWalletEarn(browser, scenario, widget, origin);
    try {
      const { page } = session;
      await arm(page, "open", { _tag: "PickerOpen" });
      await page.getByTestId("select-token").click();
      const opened = (await settled(page, "open")) - (await lastInput(page));
      await page.getByTestId("select-modal__search-input").click();
      await arm(page, "filter", {
        _tag: "PickerFiltered",
        filter: scenario.pickerFilter,
        rows: scenario.pickerFilterMatches,
      });
      await page.keyboard.type(scenario.pickerFilter);
      const filtered =
        (await settled(page, "filter")) - (await lastInput(page));
      return { pickerOpen: opened, pickerFilter: filtered };
    } finally {
      await session.close();
    }
  },
};

const stakeFlows = 5;

/**
 * Heap growth over 5 stakes of 1 ETH (Earn → Review → Steps → Complete →
 * Earn), from Earn ready to Earn ready; and Earn → Review, the first stake's
 * click on the call-to-action until Review's Confirm is enabled.
 */
const stakeFlow: Measurement = {
  measures: ["stakeFlowsHeapGrowth", "earnToReview"],
  run: async (browser, scenario, widget, origin) => {
    const session = await openWalletEarn(browser, scenario, widget, origin);
    try {
      const { page, cdp } = session;
      const before = await heapAfterGc(cdp);
      const transitions: Array<number> = [];
      for (let flow = 1; flow <= stakeFlows; flow += 1) {
        // The amount and its USD value first, so the call-to-action is
        // pressed with the amount Earn applied.
        await arm(page, `amount-${flow}`, {
          _tag: "Amount",
          digits: "1",
          usd: scenario.usdOfEth("1"),
        });
        await page.getByTestId("number-input").fill("1");
        await settled(page, `amount-${flow}`);
        await arm(page, `stake-${flow}`, { _tag: "Button", label: "Stake" });
        await settled(page, `stake-${flow}`);
        await arm(page, `review-${flow}`, { _tag: "Button", label: "Confirm" });
        await page.getByRole("button", { name: "Stake", exact: true }).click();
        transitions.push(
          (await settled(page, `review-${flow}`)) - (await lastInput(page))
        );
        await arm(page, `complete-${flow}`, {
          _tag: "Text",
          text: "Successfully staked",
        });
        await page
          .getByRole("button", { name: "Confirm", exact: true })
          .click();
        await settled(page, `complete-${flow}`);
        await arm(page, `earn-${flow}`, { _tag: "EarnReadyWithWallet" });
        await page.getByRole("button", { name: "Done", exact: true }).click();
        await settled(page, `earn-${flow}`);
      }
      const after = await heapAfterGc(cdp);
      return {
        stakeFlowsHeapGrowth: after - before,
        earnToReview: transitions[0] ?? Number.NaN,
      };
    } finally {
      await session.close();
    }
  },
};

const mountCycles = 20;

/**
 * 20 mount/remove cycles on the bare host page: heap after the last mount
 * over heap after the first, and detached widget roots after the last remove.
 */
const mountRemove: Measurement = {
  measures: ["mountRemoveHeapRatio", "mountRemoveDetachedRoots"],
  run: async (browser, scenario, widget, origin) => {
    const session = await openPage(
      browser,
      scenario,
      widget,
      origin,
      "/__perf/host.html"
    );
    try {
      const { page, cdp } = session;
      await page.waitForFunction(() => "perfHost" in window);
      const mount = () => page.evaluate(() => window.perfHost.mount());
      const remove = () => page.evaluate(() => window.perfHost.remove());
      await mount();
      const first = await heapAfterGc(cdp);
      await remove();
      for (let cycle = 2; cycle <= mountCycles; cycle += 1) {
        await mount();
        if (cycle === mountCycles) {
          const last = await heapAfterGc(cdp);
          await remove();
          return {
            mountRemoveHeapRatio: last / first,
            mountRemoveDetachedRoots: await detachedRoots(cdp),
          };
        }
        await remove();
      }
      return {};
    } finally {
      await session.close();
    }
  },
};

/** The measure groups, by the name `--measure` selects them with. */
const measurements = {
  earnReady,
  typing: amountTyping,
  picker,
  stakeFlows: stakeFlow,
  mountRemove,
} as const satisfies Record<string, Measurement>;

type MeasurementName = keyof typeof measurements;

const isMeasurementName = (name: string): name is MeasurementName =>
  Object.hasOwn(measurements, name);

type MeasureSamples = Record<MeasureId, Samples>;

type Target = { readonly widget: Widget; readonly origin: string };

/** One widget's samples of one pass. */
type PassSamples = Partial<Record<WidgetId, Partial<MeasureSamples>>>;

const samplesOf = (
  measurement: Measurement,
  values: ReadonlyArray<RunValues>,
  runs: number
): Partial<MeasureSamples> =>
  Object.fromEntries(
    measurement.measures.map((id) => {
      const measured = values.flatMap((run) => {
        const value = run[id];
        return value === undefined ? [] : [value];
      });
      const samples: Samples =
        measured.length === runs
          ? { _tag: "Measured", values: measured }
          : {
              _tag: "NotMeasurable",
              reason: `measured in ${measured.length} of ${runs} runs`,
            };
      return [id, samples];
    })
  );

/**
 * `measurement` for every widget and pass: a warm-up run per widget, then
 * `runs` rounds, each running every pass of every widget once in a fresh
 * page, so a change in the machine's load lands on both widgets and both
 * passes alike. A widget whose warm-up cannot reach a condition cannot run
 * the measure yet: every measure of the group is not yet measurable.
 */
const measure = async (
  browser: Browser,
  scenario: ScenarioModule,
  targets: ReadonlyArray<Target>,
  measurement: Measurement,
  { runs, passes }: { readonly runs: number; readonly passes: number }
): Promise<ReadonlyArray<PassSamples>> => {
  const label = measurement.measures.join(", ");
  const unmeasurable = new Map<WidgetId, Partial<MeasureSamples>>();
  for (const { widget, origin } of targets) {
    try {
      await measurement.run(browser, scenario, widget, origin);
    } catch (error) {
      // Playwright prefixes the page's error with where it was thrown.
      const reason = firstLine(
        error instanceof Error ? error.message : String(error)
      ).replace(/^page\.evaluate: Error: /u, "");
      log(`${widgetNames[widget.id]} ${label}: not yet measurable: ${reason}`);
      unmeasurable.set(
        widget.id,
        Object.fromEntries(
          measurement.measures.map((id) => [
            id,
            { _tag: "NotMeasurable", reason },
          ])
        )
      );
    }
  }
  const measurable = targets.filter(
    ({ widget }) => !unmeasurable.has(widget.id)
  );
  const values = new Map<string, Array<RunValues>>();
  for (let run = 1; run <= runs; run += 1) {
    log(`${label}: round ${run} of ${runs}`);
    for (let pass = 1; pass <= passes; pass += 1) {
      for (const { widget, origin } of measurable) {
        const key = `${pass}:${widget.id}`;
        const done = values.get(key) ?? [];
        done.push(await measurement.run(browser, scenario, widget, origin));
        values.set(key, done);
      }
    }
  }
  return Array.from({ length: passes }, (_, index) =>
    Object.fromEntries(
      targets.map(({ widget }) => {
        const samples =
          unmeasurable.get(widget.id) ??
          samplesOf(
            measurement,
            values.get(`${index + 1}:${widget.id}`) ?? [],
            runs
          );
        log(
          `pass ${index + 1} ${widgetNames[widget.id]}: ${JSON.stringify(samples)}`
        );
        return [widget.id, samples];
      })
    )
  );
};

const firstLine = (text: string) => text.split("\n")[0] ?? text;

const notRun = Object.fromEntries(
  Object.keys(measures).map((id) => [
    id,
    { _tag: "NotMeasurable", reason: "not run" },
  ])
) as MeasureSamples;

/** A widget's pass, every measure present. */
const everyMeasure = (
  samples: Partial<MeasureSamples> | undefined
): MeasureSamples => ({ ...notRun, ...samples });

const gitOutput = (...args: ReadonlyArray<string>) =>
  execFileSync("git", args, { cwd: packageRoot, encoding: "utf8" }).trim();

const intro = `# Performance

\`mise run perf:compare\` writes this file (spec §8,
\`scripts/perf/compare.ts\`); edit only the sign-offs. It builds both packages,
serves each widget with the journeys' MSW fixtures and a 500-token wallet
(\`scripts/perf/scenario.ts\`), and drives Chromium with ${cpuThrottling}× CPU
throttling over the DevTools Protocol.

- **Earn ready:** the compact playground without a wallet, from navigation
  start until Earn's call-to-action ("Connect wallet") is enabled with a token
  preselected. Neither playground exposes the moment it attaches the widget
  without instrumentation, so both are timed from navigation start.
- **Amount typing:** the compact playground with its scripted wallet; for each
  of the keystrokes \`${typedAmount}\` in the amount field, keydown until the
  field shows the amount and its USD value; the worst keystroke counts.
- **500-token picker:** the same page; the click on the token until the
  picker's first row is visible, and the filter's last keystroke until the
  list shows only the matching tokens.
- **Mount/remove:** a bare host page per widget (the old \`renderSKWidget\`
  bundle, the new \`/define\` entry; the old playground cannot remove its
  widget): 20 cycles of mount until the mount animation completes, then
  remove; heap after the last mount over heap after the first, and widget
  roots (\`[data-sk-root]\`) left in the heap after the last remove.
- **Stake flows:** the scripted-wallet page; heap growth over 5 stakes of
  1 ETH, Earn ready to Earn ready.
- **Recorded only:** Earn → Review (the call-to-action's click until Review's
  Confirm is enabled, first stake) and the frame's mount (its first size until
  its height last changed, Earn ready page).

Times are DOM conditions on the journeys' test ids, observed by an injected
\`MutationObserver\` with \`performance.now()\` (\`scripts/perf/page-probe.ts\`);
heap is used JS and DOM heap after forced garbage collection. Each measure has
a warm-up run per widget, then rounds that run each widget once per pass, so
both widgets and both passes share the machine's load as it changes; the two
passes show how steady each median is (the issue allows under 5%).
`;

const main = async () => {
  const { values } = parseArgs({
    options: {
      label: { type: "string", default: "after the Design System" },
      runs: { type: "string", default: "10" },
      passes: { type: "string", default: "2" },
      measure: { type: "string", multiple: true },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const runs = Number(values.runs);
  const passCount = Number(values.passes);
  const names = values.measure ?? Object.keys(measurements);
  const unknown = names.filter((name) => !isMeasurementName(name));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown --measure ${unknown.join(", ")}; choose from ${Object.keys(measurements).join(", ")}`
    );
  }
  const selected = names
    .filter(isMeasurementName)
    .map((name) => measurements[name]);
  for (const widget of widgets) await assertBuilt(widget);
  const scenario = await loadScenario();
  const browser = await chromium.launch();
  const servers = await Promise.all(widgets.map(serveWidget));
  const targets = widgets.map((widget, index) => ({
    widget,
    origin: servers[index]?.url ?? "",
  }));
  const samples: Array<PassSamples> = Array.from(
    { length: passCount },
    () => ({})
  );
  const load = { start: loadavg(), end: loadavg() };
  try {
    for (const measurement of selected) {
      const measured = await measure(browser, scenario, targets, measurement, {
        runs,
        passes: passCount,
      });
      for (const [index, pass] of measured.entries()) {
        for (const widget of widgets) {
          const target = samples[index] ?? {};
          target[widget.id] = { ...target[widget.id], ...pass[widget.id] };
          samples[index] = target;
        }
      }
    }
    load.end = loadavg();
  } finally {
    await Promise.all(servers.map((server) => server.stop()));
    await browser.close();
  }
  if (values["dry-run"]) return;
  const section = renderRun({
    label: values.label,
    date: new Date().toISOString().slice(0, 10),
    commit: gitOutput("rev-parse", "--short=10", "HEAD"),
    branch: gitOutput("branch", "--show-current"),
    browser: `Chromium ${browser.version()}`,
    runs,
    cpuThrottling,
    load: `${load.start[0]?.toFixed(1)} → ${load.end[0]?.toFixed(1)}`,
    measures: selected.flatMap((measurement) => measurement.measures),
    passes: samples.map((pass) => ({
      legacy: everyMeasure(pass.legacy),
      next: everyMeasure(pass.next),
    })),
  });
  const reportPath = join(packageRoot, "PERF.md");
  const existing = await readFile(reportPath, "utf8").catch(() => undefined);
  await writeFile(reportPath, updatePerfReport(existing, intro, section));
  // Tables aligned as `lint:format` expects.
  execFileSync("pnpm", ["exec", "oxfmt", reportPath], {
    cwd: join(packageRoot, "../.."),
    stdio: "ignore",
  });
  log(`wrote ${reportPath}`);
};

try {
  await main();
} catch (error) {
  console.error(
    `[perf] FAIL ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`
  );
  process.exitCode = 1;
}
