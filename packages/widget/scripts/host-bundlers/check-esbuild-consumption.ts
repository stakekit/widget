/**
 * Checks that an esbuild host, such as Angular's application builder, can
 * bundle the built package for the browser: the root entry, `/define` and
 * the CDN file (the same `dist/yield-widget.js`), resolved through the
 * package's `exports` as a host resolves them. It also limits what one
 * constant imported from the root loads, which the package's `sideEffects`
 * decides. Run via `pnpm check:host-bundlers` after `build:package`.
 */
import { join, relative } from "node:path";

import { build, type Message } from "esbuild";

import { packageRoot } from "../paths.ts";
import { withBundlerHost } from "./bundler-host.ts";

// Measured on 2026-12-22 at 1,241,680 bytes minified. esbuild keeps every
// static chunk of the root that `sideEffects` lists: 2.37 MB with all of them.
const maxConstantBytes = 1_400_000;

const isBuildFailure = (
  error: unknown
): error is { readonly errors: ReadonlyArray<Message> } =>
  error instanceof Error && "errors" in error && Array.isArray(error.errors);

const entries = {
  "root.js":
    'import { defineYieldWidget } from "@stakekit/widget";\ndefineYieldWidget();\n',
  "define.js": 'import "@stakekit/widget/define";\n',
};
const constantEntry = "constant.js";

/** The minified bytes a host's page loads before `constantEntry` runs. */
const constantLoadBytes = async (host: string): Promise<number> => {
  const { metafile } = await build({
    absWorkingDir: host,
    bundle: true,
    entryPoints: [constantEntry],
    format: "esm",
    logLevel: "silent",
    metafile: true,
    minify: true,
    outdir: "out",
    platform: "browser",
    preserveSymlinks: true,
    splitting: true,
    write: false,
  });
  // A set's iteration also visits the files added during it.
  const files = new Set([`out/${constantEntry}`]);
  let bytes = 0;
  for (const file of files) {
    const output = metafile.outputs[file];
    if (output === undefined) throw new Error(`esbuild did not emit ${file}.`);
    bytes += output.bytes;
    for (const { kind, path } of output.imports) {
      if (kind === "import-statement") files.add(path);
    }
  }
  return bytes;
};

const hostFiles = {
  ...entries,
  [constantEntry]:
    'import { EvmChainIds } from "@stakekit/widget";\nconsole.log(EvmChainIds);\n',
};

await withBundlerHost(hostFiles, async (host) => {
  const errors = await build({
    absWorkingDir: host,
    bundle: true,
    entryPoints: [
      ...Object.keys(entries).map((file) => join(host, file)),
      join(packageRoot, "dist/yield-widget.js"),
    ],
    format: "esm",
    logLevel: "silent",
    outdir: join(host, "out"),
    platform: "browser",
    preserveSymlinks: true,
    splitting: true,
    write: false,
  }).then(
    (result) => result.errors,
    (error: unknown) => {
      if (isBuildFailure(error)) return error.errors;
      throw error;
    }
  );
  if (errors.length > 0) {
    console.error(
      [
        "esbuild could not bundle the built widget for the browser.",
        ...errors.map((message) =>
          message.location
            ? `  ${relative(packageRoot, message.location.file)}:${String(message.location.line)}: ${message.text}`
            : `  ${message.text}`
        ),
      ].join("\n")
    );
    process.exitCode = 1;
    return;
  }
  const constantBytes = await constantLoadBytes(host);
  if (constantBytes > maxConstantBytes) {
    console.error(
      `esbuild loads ${String(constantBytes)} bytes for EvmChainIds from the root (at most ${String(maxConstantBytes)}).`
    );
    process.exitCode = 1;
    return;
  }
  console.log(
    `esbuild bundled the root entry, /define and the CDN file for the browser; EvmChainIds alone loads ${String(constantBytes)} bytes.`
  );
});
