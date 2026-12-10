/**
 * Roots for nested `widget-next` scripts.
 *
 * `packageRoot` is `packages/widget-next`; `repositoryRoot` is the monorepo
 * root; `legacyPackageRoot` is the old `packages/widget`, whose test files
 * the test ledger lists and whose build `perf:compare` measures.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const repositoryRoot = join(packageRoot, "../..");
export const legacyPackageRoot = join(packageRoot, "../widget");
