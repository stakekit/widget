/**
 * Type-checks the packed package from an isolated consumer project
 * (`tests/package-types/root-consumer.ts`), with Bundler and NodeNext module
 * resolution. Source checks resolve unpublished files from the workspace;
 * this consumer installs only the tarball, so resolution follows the package
 * manifest and packed contents. Run after `build:types`.
 */
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { installPackedPackage } from "../pack.ts";
import { packageRoot } from "../paths.ts";

const tsc = createRequire(import.meta.url).resolve("typescript/lib/tsc.js");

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
  const consumer = join(root, "consumer");
  console.log("[package-types] pack and install");
  await installPackedPackage(join(consumer, "node_modules/@stakekit/widget"));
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
          // Declarations, as a wrapper library emits them: every type the
          // consumer exports must be nameable through the package exports.
          declaration: true,
          emitDeclarationOnly: true,
          outDir: `./out-${resolution.toLowerCase()}`,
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
