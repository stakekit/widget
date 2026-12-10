/**
 * Architecture check for Modules, layer imports and test layout.
 *
 * Run via `pnpm check-hygiene:architecture`. Cruises `src` with the
 * dependency-cruiser config, then fails on Module cycles and on test
 * directories that mirror no `src` directory.
 */
import { readdirSync } from "node:fs";
import { join, sep } from "node:path";

import { cruise, format } from "dependency-cruiser";

import { packageRoot } from "../paths.ts";
import architectureConfiguration from "./dependency-cruiser.config.mts";
import { findModuleCycles, formatModuleCycles } from "./module-cycle-policy.ts";
import { findMisplacedTestDirectories } from "./test-layout-policy.ts";

const { options: configuredOptions = {}, ...ruleSet } =
  architectureConfiguration;
const cruiseOutput = await cruise(["src"], {
  ...configuredOptions,
  baseDir: packageRoot,
  ruleSet,
  validate: true,
});

if (typeof cruiseOutput.output === "string") {
  throw new TypeError("dependency-cruiser returned text instead of its graph");
}

const dependencyReport = await format(cruiseOutput.output, {
  outputType: "err-long",
});

if (typeof dependencyReport.output === "string") {
  process.stdout.write(dependencyReport.output);
}

const moduleCycles = findModuleCycles(cruiseOutput.output);

if (moduleCycles.length > 0) {
  process.stderr.write(`${formatModuleCycles(moduleCycles)}\n`);
}

const listRelativePaths = (
  root: string,
  kind: "directories" | "files"
): ReadonlyArray<string> =>
  readdirSync(join(packageRoot, root), { recursive: true, withFileTypes: true })
    .filter((entry) =>
      kind === "directories" ? entry.isDirectory() : entry.isFile()
    )
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(join(packageRoot, root).length + 1)
        .split(sep)
        .join("/")
    );

const misplacedTestDirectories = findMisplacedTestDirectories({
  sourceDirectories: new Set(listRelativePaths("src", "directories")),
  testFiles: listRelativePaths("tests", "files"),
});

if (misplacedTestDirectories.length > 0) {
  process.stderr.write(
    `Test directories must mirror a src directory, or be a support directory:\n${misplacedTestDirectories
      .map((directory) => `  tests/${directory}`)
      .join("\n")}\n`
  );
}

if (
  dependencyReport.exitCode !== 0 ||
  moduleCycles.length > 0 ||
  misplacedTestDirectories.length > 0
) {
  process.exitCode = 1;
}
