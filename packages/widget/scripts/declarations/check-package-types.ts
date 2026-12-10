/**
 * Type-checks the packed package from an isolated consumer project
 * (`tests/package-types/root-consumer.ts`), with Bundler and NodeNext module
 * resolution, and `/jsx`, `/jsx/preact` and `/jsx/solid` from a React 19, a
 * React 18, a Preact and a Solid consumer
 * (`tests/package-types/jsx-*-consumer.tsx`), each with only its framework
 * installed beside the package, at a version the package's peer range admits.
 * Source checks resolve unpublished files from the workspace;
 * this consumer installs only the tarball, so resolution follows the package
 * manifest and packed contents. Run after `build:types`.
 */
import { spawnSync } from "node:child_process";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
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

/**
 * Each framework's JSX consumer: its file (`jsx-<consumer>-consumer.tsx`),
 * compiler options, and the packages it installs, each by its name in the
 * consumer and its name among this package's devDependencies.
 */
const jsxConsumers = [
  {
    framework: "react",
    consumer: "react",
    jsx: { jsx: "react-jsx", jsxImportSource: "react" },
    packages: { react: "react", "@types/react": "@types/react" },
  },
  // A React 18 host's types: `@stakekit/widget-react` supports React 18, so
  // its hosts install this package beside @types/react 18.
  {
    framework: "react-18",
    consumer: "react",
    jsx: { jsx: "react-jsx", jsxImportSource: "react" },
    packages: { react: "react", "@types/react": "@types/react-18" },
  },
  {
    framework: "preact",
    consumer: "preact",
    jsx: { jsx: "react-jsx", jsxImportSource: "preact" },
    packages: { preact: "preact" },
  },
  {
    framework: "solid",
    consumer: "solid",
    jsx: { jsx: "preserve", jsxImportSource: "solid-js" },
    packages: { "solid-js": "solid-js" },
  },
] as const;

/**
 * Whether a `>=<version>` peer range admits `version`, as a strict-peer
 * install checks it. Fails on any other range form.
 */
const admits = (range: string, version: string) => {
  const floor = /^>=(\d+(?:\.\d+){0,2})$/u.exec(range)?.[1];
  if (floor === undefined) {
    throw new Error(`Unsupported peer range ${range}`);
  }
  const wanted = floor.split(".").map(Number);
  const installed = version.split(/[.+-]/u, 3).map(Number);
  for (const [index, part] of installed.entries()) {
    const floorPart = wanted[index] ?? 0;
    if (part !== floorPart) return part > floorPart;
  }
  return true;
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
  const { peerDependencies } = JSON.parse(
    await readFile(
      join(consumer, "node_modules/@stakekit/widget/package.json"),
      "utf8"
    )
  ) as { peerDependencies: Record<string, string> };
  for (const { framework, consumer: file, jsx, packages } of jsxConsumers) {
    const jsxConsumer = join(root, `jsx-${framework}`);
    await mkdir(join(jsxConsumer, "node_modules/@stakekit"), {
      recursive: true,
    });
    await cp(
      join(consumer, "node_modules/@stakekit/widget"),
      join(jsxConsumer, "node_modules/@stakekit/widget"),
      { recursive: true }
    );
    for (const [name, source] of Object.entries(packages)) {
      const target = join(jsxConsumer, "node_modules", name);
      await mkdir(dirname(target), { recursive: true });
      const installed = await realpath(
        join(packageRoot, "node_modules", source)
      );
      await symlink(installed, target);
      const range = peerDependencies[name];
      if (range === undefined) continue;
      const { version } = JSON.parse(
        await readFile(join(installed, "package.json"), "utf8")
      ) as { version: string };
      if (!admits(range, version)) {
        throw new Error(
          `The ${framework} consumer's ${name}@${version} is outside the peer range ${range}: a strict-peer install fails`
        );
      }
    }
    await copyFile(
      join(packageRoot, `tests/package-types/jsx-${file}-consumer.tsx`),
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
