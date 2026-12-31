/**
 * Roots for nested scripts: `packageRoot` is `packages/widget`;
 * `repositoryRoot` is the monorepo root.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const repositoryRoot = join(packageRoot, "../..");
