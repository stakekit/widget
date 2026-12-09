/**
 * Type-checks the packed package from an isolated consumer project
 * (`tests/package-types/root-consumer.ts`), with Bundler and NodeNext module
 * resolution. Source checks resolve unpublished files from the workspace;
 * this consumer installs only the tarball, so resolution follows the package
 * manifest and packed contents. Run after `build:types`.
 */
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { packageRoot } from "../paths.ts";

const tsc = createRequire(import.meta.url).resolve("typescript/lib/tsc.js");

const run = (
  label: string,
  command: string,
  args: ReadonlyArray<string>,
  cwd: string
) => {
  console.log(`[package-types] ${label}`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (result.status !== 0) throw new Error(`${label} failed`);
};

const typeCheck = (label: string, cwd: string, project: string) => {
  console.log(`[package-types] ${label}`);
  const result = spawnSync(
    process.execPath,
    [tsc, "--project", project, "--pretty", "false"],
    {
      cwd,
      stdio: "inherit",
    }
  );
  if (result.status !== 0) throw new Error(`${label} failed`);
};

const root = await mkdtemp(join(tmpdir(), "yield-widget-package-types-"));
try {
  const tarball = join(root, "package.tgz");
  run("pack", "pnpm", ["pack", "--out", tarball], packageRoot);
  const installed = join(root, "consumer/node_modules/@stakekit/widget-next");
  await mkdir(installed, { recursive: true });
  run(
    "extract",
    "tar",
    ["-xzf", tarball, "-C", installed, "--strip-components", "1"],
    root
  );
  const consumer = join(root, "consumer");
  await copyFile(
    join(packageRoot, "tests/package-types/root-consumer.ts"),
    join(consumer, "consumer.ts")
  );
  await writeFile(
    join(consumer, "package.json"),
    JSON.stringify({
      name: "package-types-consumer",
      private: true,
      type: "module",
    })
  );
  for (const resolution of ["Bundler", "NodeNext"] as const) {
    const project = join(consumer, `tsconfig.${resolution.toLowerCase()}.json`);
    await writeFile(
      project,
      JSON.stringify({
        compilerOptions: {
          exactOptionalPropertyTypes: true,
          lib: ["ES2022", "DOM", "DOM.Iterable"],
          module: resolution === "NodeNext" ? "NodeNext" : "ESNext",
          moduleResolution: resolution,
          noEmit: true,
          skipLibCheck: false,
          strict: true,
          target: "ES2022",
          types: [],
          verbatimModuleSyntax: true,
        },
        files: ["./consumer.ts"],
      })
    );
    typeCheck(
      `type-check the root consumer with ${resolution} resolution`,
      consumer,
      project
    );
  }
  console.log(
    "[package-types] Packed declarations resolve for the root consumer"
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
