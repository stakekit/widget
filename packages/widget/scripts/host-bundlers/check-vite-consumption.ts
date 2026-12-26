/**
 * Checks what a Vite host's production build keeps of the built package,
 * which the package's `sideEffects` decides:
 *
 * - `/define`: every chunk has code, every custom element `dist` registers on
 *   import is still registered (WalletConnect's dialog, `w3m-modal`, among
 *   them), and every asset is emitted, with no URL left pointing into `dist`;
 * - one constant imported from the root: the element is tree-shaken away, so
 *   the build stays within `maxConstantBytes`.
 *
 * Run via `pnpm check:host-bundlers` after `build:package`.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, parse } from "node:path";

import { build, type Rolldown } from "vite";

import { packageRoot } from "../paths.ts";
import { withBundlerHost } from "./bundler-host.ts";

const dist = join(packageRoot, "dist");

// Measured on 2026-12-22 at 54,677 bytes. The element's own chunk alone is
// 500 kB, so this fails on the element rather than on ordinary growth.
const maxConstantBytes = 100_000;

// Lit's compiled `@customElement("name")` in minified code: `[u(`name`)]`.
const elementRegistration = /\[[\w$]+\((["'`])([a-z][\w.]*-[\w.-]*)\1\)\]/gu;

const registeredElements = (code: string): ReadonlyArray<string> =>
  [...code.matchAll(elementRegistration)].flatMap(([, , name]) => name ?? []);

const buildHost = async (host: string, entry: string) => {
  const result = await build({
    root: host,
    configFile: false,
    logLevel: "error",
    build: {
      write: false,
      reportCompressedSize: false,
      rolldownOptions: { input: join(host, entry) },
    },
  });
  const outputs = [result]
    .flat()
    .flatMap((each) => ("output" in each ? each.output : []));
  return {
    chunks: outputs.filter(
      (output): output is Rolldown.OutputChunk => output.type === "chunk"
    ),
    assets: outputs.filter(
      (output): output is Rolldown.OutputAsset => output.type === "asset"
    ),
  };
};

const failures: Array<string> = [];

await withBundlerHost(
  {
    "define.js": 'import "@stakekit/widget/define";\n',
    "constant.js":
      'import { EvmChainIds } from "@stakekit/widget";\nconsole.log(EvmChainIds);\n',
  },
  async (host) => {
    const chunkFiles = (
      await readdir(join(dist, "chunks"), { recursive: true })
    ).filter((file) => file.endsWith(".js"));
    const built = await Promise.all(
      chunkFiles.map((file) => readFile(join(dist, "chunks", file), "utf8"))
    );
    const expected = new Set(built.flatMap(registeredElements));
    if (!expected.has("w3m-modal")) {
      failures.push("dist does not register w3m-modal.");
    }

    const define = await buildHost(host, "define.js");
    for (const { fileName, code } of define.chunks) {
      if (code.replace(/export\s*\{\s*\};?/gu, "").trim() === "") {
        failures.push(`/define: ${fileName} is empty.`);
      }
      if (/\.\.\/assets\//u.test(code)) {
        failures.push(`/define: ${fileName} still loads an asset from dist.`);
      }
    }
    const kept = new Set(
      define.chunks.flatMap(({ code }) => registeredElements(code))
    );
    const lost = [...expected].filter((name) => !kept.has(name));
    if (lost.length > 0) {
      failures.push(`/define: not registered: ${lost.join(", ")}.`);
    }
    for (const file of await readdir(join(dist, "assets"))) {
      const { name } = parse(file);
      const emitted = define.assets.find(({ fileName }) =>
        fileName.includes(name)
      );
      if (emitted === undefined || emitted.source.length === 0) {
        failures.push(`/define: ${file} is not emitted.`);
      }
    }

    const constant = await buildHost(host, "constant.js");
    const constantBytes = constant.chunks.reduce(
      (sum, { code }) => sum + Buffer.byteLength(code),
      0
    );
    if (constantBytes > maxConstantBytes) {
      failures.push(
        `Root: importing EvmChainIds bundles ${String(constantBytes)} bytes (at most ${String(maxConstantBytes)}).`
      );
    }
  }
);

if (failures.length > 0) {
  console.error(
    ["A Vite host's build of the widget is broken.", ...failures].join("\n  ")
  );
  process.exitCode = 1;
} else {
  console.log(
    "Vite bundled /define with its registered elements and assets, and tree-shook the root entry."
  );
}
