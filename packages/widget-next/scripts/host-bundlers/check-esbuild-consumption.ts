/**
 * Checks that an esbuild host, such as Angular's application builder, can
 * bundle the built package for the browser: the root entry, `/define` and
 * the CDN file (the same `dist/yield-widget.js`), resolved through the
 * package's `exports` as a host resolves them. Run via
 * `pnpm check:host-bundlers` after `build:package` and `build:types`.
 */
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import { build, type Message } from "esbuild";

import { packageRoot } from "../paths.ts";

const isBuildFailure = (
  error: unknown
): error is { readonly errors: ReadonlyArray<Message> } =>
  error instanceof Error && "errors" in error && Array.isArray(error.errors);

const host = await mkdtemp(join(tmpdir(), "yield-widget-host-bundlers-"));
try {
  const installed = join(host, "node_modules/@stakekit/widget-next");
  await mkdir(join(host, "node_modules/@stakekit"), { recursive: true });
  await symlink(packageRoot, installed, "dir");
  const entries = {
    "root.js":
      'import { defineYieldWidget } from "@stakekit/widget-next";\ndefineYieldWidget();\n',
    "define.js": 'import "@stakekit/widget-next/define";\n',
  };
  for (const [file, source] of Object.entries(entries)) {
    await writeFile(join(host, file), source);
  }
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
  } else {
    console.log(
      "esbuild bundled the root entry, /define and the CDN file for the browser."
    );
  }
} finally {
  await rm(host, { recursive: true, force: true });
}
