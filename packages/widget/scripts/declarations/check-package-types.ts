/**
 * Type-checks the packed package from an isolated consumer project, with
 * Bundler and NodeNext module resolution. Source checks resolve unpublished
 * files from the workspace; this consumer installs only the tarball, so
 * resolution follows the package manifest and packed contents. Run after
 * `build:types`.
 *
 * - `root-consumer.ts` compiles with no other package installed: the root
 *   and `/define` need no React or other types.
 * - `react-consumer.tsx` and `react-opt-out.tsx` then compile with React's
 *   types: `/react` types `<yield-widget>` in JSX, and without it React's
 *   JSX has no such element.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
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

const require = createRequire(import.meta.url);
const tsc = require.resolve("typescript/lib/tsc.js");

const resolutions = ["Bundler", "NodeNext"] as const;
const reactConsumers = ["react-consumer.tsx", "react-opt-out.tsx"] as const;

const typeCheck = async (
  consumer: string,
  file: string,
  resolution: (typeof resolutions)[number]
) => {
  const name = `${file.replace(/\.tsx?$/u, "")}.${resolution.toLowerCase()}`;
  const project = join(consumer, `tsconfig.${name}.json`);
  await writeFile(
    project,
    JSON.stringify({
      compilerOptions: {
        exactOptionalPropertyTypes: true,
        jsx: "react-jsx",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        module: resolution === "NodeNext" ? "NodeNext" : "ESNext",
        moduleResolution: resolution,
        // Declarations, as a wrapper library emits them: every type the
        // consumer exports must be nameable through the package exports.
        declaration: true,
        emitDeclarationOnly: true,
        outDir: `./out-${name}`,
        skipLibCheck: false,
        strict: true,
        target: "ES2022",
        types: [],
        verbatimModuleSyntax: true,
      },
      files: [`./${file}`],
    })
  );
  console.log(
    `[package-types] type-check ${file} with ${resolution} resolution`
  );
  const result = spawnSync(
    process.execPath,
    [tsc, "--project", project, "--pretty", "false"],
    { cwd: consumer, stdio: "inherit" }
  );
  if (result.status !== 0) {
    throw new Error(`${file} with ${resolution} resolution failed`);
  }
};

const root = await mkdtemp(join(tmpdir(), "yield-widget-package-types-"));
try {
  const consumer = join(root, "consumer");
  console.log("[package-types] pack and install");
  const installed = join(consumer, "node_modules/@stakekit/widget");
  await installPackedPackage(installed);
  await writeFile(
    join(consumer, "package.json"),
    JSON.stringify({
      name: "package-types-consumer",
      private: true,
      type: "module",
    })
  );
  // Editors follow `customElements`; tools can import the same file directly.
  const metadata: { customElements: string } = JSON.parse(
    await readFile(join(installed, "package.json"), "utf8")
  );
  const host = createRequire(join(consumer, "package.json"));
  const manifest = host.resolve("@stakekit/widget/custom-elements.json");
  assert.equal(
    manifest,
    await realpath(join(installed, metadata.customElements))
  );
  assert.partialDeepStrictEqual(JSON.parse(await readFile(manifest, "utf8")), {
    modules: [
      {
        declarations: [
          {
            tagName: "yield-widget",
            customElement: true,
            members: [
              {
                kind: "field",
                name: "config",
                type: { text: "YieldWidgetConfiguration" },
              },
              {
                kind: "method",
                name: "update",
                parameters: [{ type: { text: "YieldWidgetUpdate" } }],
              },
            ],
            attributes: [{ name: "api-key", fieldName: "apiKey" }],
            events: [{ name: "yield-track" }],
            slots: [{ name: "chain-picker" }, { name: "footer" }],
            cssParts: [{ name: "frame" }],
          },
        ],
        exports: [{ kind: "custom-element-definition", name: "yield-widget" }],
      },
    ],
  });

  for (const file of ["root-consumer.ts", ...reactConsumers]) {
    await copyFile(
      join(packageRoot, "tests/package-types", file),
      join(consumer, file)
    );
  }

  for (const resolution of resolutions) {
    await typeCheck(consumer, "root-consumer.ts", resolution);
  }

  // React's types as a React host installs them; the link resolves to the
  // store, beside `csstype`.
  await mkdir(join(consumer, "node_modules/@types"), { recursive: true });
  await symlink(
    dirname(require.resolve("@types/react/package.json")),
    join(consumer, "node_modules/@types/react"),
    "dir"
  );
  for (const file of reactConsumers) {
    for (const resolution of resolutions) {
      await typeCheck(consumer, file, resolution);
    }
  }
  console.log("[package-types] Packed declarations resolve for every consumer");
} finally {
  await rm(root, { recursive: true, force: true });
}
