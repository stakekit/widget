/**
 * Type-checks the packed package from an isolated consumer project
 * (`tests/package-types/root-consumer.ts`), with Bundler and NodeNext module
 * resolution, and `/jsx`, `/jsx/preact` and `/jsx/solid` from a React, a Preact
 * and a Solid consumer
 * (`tests/package-types/jsx-*-consumer.tsx`), each with only its framework
 * installed beside the package. Source checks resolve unpublished files from the workspace;
 * this consumer installs only the tarball, so resolution follows the package
 * manifest and packed contents. Run after `build:types`.
 */
import { spawnSync } from "node:child_process";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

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

const compilerOptions = {
  exactOptionalPropertyTypes: true,
  lib: ["ES2022", "DOM", "DOM.Iterable"],
  skipLibCheck: false,
  strict: true,
  target: "ES2022",
  types: [],
  verbatimModuleSyntax: true,
};

/** Each framework's JSX consumer, its compiler options and what it installs. */
const jsxConsumers = [
  {
    framework: "react",
    jsx: { jsx: "react-jsx", jsxImportSource: "react" },
    packages: ["react", "@types/react"],
  },
  {
    framework: "preact",
    jsx: { jsx: "react-jsx", jsxImportSource: "preact" },
    packages: ["preact"],
  },
  {
    framework: "solid",
    jsx: { jsx: "preserve", jsxImportSource: "solid-js" },
    packages: ["solid-js"],
  },
] as const;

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
          ...compilerOptions,
          module: resolution === "NodeNext" ? "NodeNext" : "ESNext",
          moduleResolution: resolution,
          // Declarations, as a wrapper library emits them: every type the
          // consumer exports must be nameable through the package exports.
          declaration: true,
          emitDeclarationOnly: true,
          outDir: `./out-${resolution.toLowerCase()}`,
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
  // The package beside its framework, as a flat install lays them out (pnpm
  // links them through the package's optional peer dependencies), so `/jsx`
  // resolves the framework it augments. The framework's packages are linked
  // from this package's devDependencies: their own dependencies resolve
  // beside their real paths.
  for (const { framework, jsx, packages } of jsxConsumers) {
    const jsxConsumer = join(root, `jsx-${framework}`);
    await mkdir(join(jsxConsumer, "node_modules/@stakekit"), {
      recursive: true,
    });
    await cp(
      join(consumer, "node_modules/@stakekit/widget"),
      join(jsxConsumer, "node_modules/@stakekit/widget"),
      { recursive: true }
    );
    for (const name of packages) {
      const target = join(jsxConsumer, "node_modules", name);
      await mkdir(dirname(target), { recursive: true });
      await symlink(
        await realpath(join(packageRoot, "node_modules", name)),
        target
      );
    }
    await copyFile(
      join(packageRoot, `tests/package-types/jsx-${framework}-consumer.tsx`),
      join(jsxConsumer, "consumer.tsx")
    );
    await writeFile(
      join(jsxConsumer, "package.json"),
      JSON.stringify({
        name: `jsx-${framework}-consumer`,
        private: true,
        type: "module",
      })
    );
    const project = join(jsxConsumer, "tsconfig.json");
    await writeFile(
      project,
      JSON.stringify({
        compilerOptions: {
          ...compilerOptions,
          ...jsx,
          noEmit: true,
          module: "ESNext",
          moduleResolution: "Bundler",
        },
        files: ["./consumer.tsx"],
      })
    );
    typeCheck(
      `type-check /jsx in a ${framework} consumer`,
      jsxConsumer,
      project
    );
  }
  console.log(
    "[package-types] Packed declarations resolve for the root and JSX consumers"
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
