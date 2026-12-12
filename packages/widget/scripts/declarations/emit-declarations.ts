/**
 * Writes the published declarations under `dist/types` (spec §2):
 *
 * - `index.d.ts`, `define.d.ts` and `react.d.ts`: each entry transpiled alone under
 *   `isolatedDeclarations`, so implementation imports drop out and the
 *   declaration references only `src/public-api`;
 * - `public-api/`: the hand-written host types, and the Domain contracts
 *   (`domain/`, with what they read) they re-export, emitted by
 *   `tsc --build tsconfig.build.json --force`.
 *
 * Entries reference only public-api types. The only external dependency
 * allowed anywhere in the graph is React's JSX in the opt-in `react.d.ts`.
 */
import { execFileSync } from "node:child_process";
import { rename, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

import { API, formatDiagnostics } from "typescript/sync";

import { packageRoot } from "../paths.ts";
import {
  declarationSpecifiers,
  resolveDeclaration,
} from "./declaration-graph.ts";

const entries = ["index", "define", "react"] as const;
const typesRoot = join(packageRoot, "dist/types");
const reactEntry = join(typesRoot, "react.d.ts");
const buildRoot = join(packageRoot, "dist/types-build");

await rm(typesRoot, { recursive: true, force: true });
await rm(buildRoot, { recursive: true, force: true });

// The incremental cache survives the clean above. Always emit every contract.
execFileSync("tsc", ["--build", "tsconfig.build.json", "--force"], {
  cwd: packageRoot,
  stdio: "inherit",
});

// `rootDir` is `src`: `public-api/` and the modules its declarations read.
await rename(buildRoot, typesRoot);

using api = new API();
for (const entry of entries) {
  const sourcePath = join(packageRoot, "src", `${entry}.ts`);
  const { diagnostics = [], outputText } = api.transpileDeclarationFromFile(
    sourcePath,
    {
      compilerOptions: { declaration: true, isolatedDeclarations: true },
      reportDiagnostics: true,
    }
  );
  if (diagnostics.length > 0) {
    throw new Error(
      `src/${entry}.ts must state every public type explicitly:\n${formatDiagnostics(diagnostics, api)}`
    );
  }
  await writeFile(join(typesRoot, `${entry}.d.ts`), outputText);
}

const entryFiles = entries.map((entry) => join(typesRoot, `${entry}.d.ts`));
const pending = [...entryFiles];
const visited = new Set<string>();
for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
  if (visited.has(file)) continue;
  visited.add(file);
  using declaration = api.createSourceFileFromFile(file);
  for (const specifier of declarationSpecifiers(declaration.sourceFile)) {
    if (file === reactEntry && specifier === "react") continue;
    if (!specifier.startsWith(".")) {
      throw new Error(
        `${relative(typesRoot, file)} depends on external package ${specifier}.`
      );
    }
    if (entryFiles.includes(file) && !specifier.startsWith("./public-api/")) {
      throw new Error(
        `${relative(typesRoot, file)} publishes implementation module ${specifier}. ` +
          "Annotate exported values with src/public-api types."
      );
    }
    pending.push(await resolveDeclaration(typesRoot, file, specifier));
  }
}
console.log(
  `[declarations] wrote ${String(visited.size)} files under dist/types`
);
