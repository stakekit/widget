/**
 * Writes the published declarations under `dist/types` (spec §2):
 *
 * - `index.d.ts` and `define.d.ts`: each entry transpiled alone under
 *   `isolatedDeclarations`, so implementation imports drop out and the
 *   declaration references only `src/public-api`;
 * - `public-api/`: the hand-written host types, and the Domain contracts
 *   (`domain/`, with what they read) they re-export, emitted by
 *   `tsc -p tsconfig.build.json`;
 * - `public-api/jsx*.d.ts` (`/jsx`, `/jsx/preact`, `/jsx/solid`), copied
 *   as written: each augments the JSX namespace of a framework the package
 *   does not depend on, which only a declaration file can do without it in
 *   the program.
 *
 * Fails when an entry needs implementation types or when a declaration
 * imports anything outside `dist/types`.
 */
import { spawnSync } from "node:child_process";
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, relative } from "node:path";

import ts from "typescript";

import { packageRoot } from "../paths.ts";
import {
  declarationSpecifiers,
  resolveDeclaration,
} from "./declaration-graph.ts";

const entries = ["index", "define"] as const;
const typesRoot = join(packageRoot, "dist/types");
const buildRoot = join(packageRoot, "dist/types-build");

await rm(typesRoot, { recursive: true, force: true });
await rm(buildRoot, { recursive: true, force: true });

const tsc = createRequire(import.meta.url).resolve("typescript/lib/tsc.js");
const emitted = spawnSync(
  process.execPath,
  [tsc, "--project", join(packageRoot, "tsconfig.build.json")],
  { cwd: packageRoot, stdio: "inherit" }
);
if (emitted.status !== 0) {
  throw new Error("tsc could not emit the public-api declarations.");
}

// `rootDir` is `src`: `public-api/` and the modules its declarations read.
await cp(buildRoot, typesRoot, { recursive: true });
await rm(buildRoot, { recursive: true, force: true });
const jsxDeclarations = [
  "jsx.d.ts",
  "jsx-preact.d.ts",
  "jsx-solid.d.ts",
  "jsx-props.d.ts",
].map((file) => `public-api/${file}`);
for (const file of jsxDeclarations) {
  await cp(join(packageRoot, "src", file), join(typesRoot, file));
}

for (const entry of entries) {
  const sourcePath = join(packageRoot, "src", `${entry}.ts`);
  const { diagnostics = [], outputText } = ts.transpileDeclaration(
    await readFile(sourcePath, "utf8"),
    {
      compilerOptions: { declaration: true, isolatedDeclarations: true },
      fileName: sourcePath,
      reportDiagnostics: true,
    }
  );
  if (diagnostics.length > 0) {
    throw new Error(
      `src/${entry}.ts must state every public type explicitly:\n${diagnostics
        .map((diagnostic) =>
          ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")
        )
        .join("\n")}`
    );
  }
  const implementation = [
    ...declarationSpecifiers(`${entry}.d.ts`, outputText),
  ].filter((specifier) => !specifier.startsWith("./public-api/"));
  if (implementation.length > 0) {
    throw new Error(
      `src/${entry}.ts publishes implementation modules: ${implementation.join(", ")}. ` +
        "Annotate exported values with src/public-api types."
    );
  }
  await writeFile(join(typesRoot, `${entry}.d.ts`), outputText);
}

// Every declaration a host loads resolves inside `dist/types`, and none
// needs another package's types.
const pending = [
  ...entries.map((entry) => join(typesRoot, `${entry}.d.ts`)),
  ...jsxDeclarations.map((file) => join(typesRoot, file)),
];
const visited = new Set<string>();
for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
  if (visited.has(file)) continue;
  visited.add(file);
  for (const specifier of declarationSpecifiers(
    file,
    await readFile(file, "utf8")
  )) {
    if (!specifier.startsWith(".")) {
      throw new Error(
        `${relative(typesRoot, file)} imports ${specifier}; the declarations reference no other package.`
      );
    }
    pending.push(await resolveDeclaration(typesRoot, file, specifier));
  }
}
console.log(
  `[declarations] wrote ${String(visited.size)} files under dist/types`
);
