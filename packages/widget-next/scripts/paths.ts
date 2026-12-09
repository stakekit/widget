/**
 * Package roots for nested `widget-next` scripts.
 *
 * `packageRoot` is `packages/widget-next`; `legacyPackageRoot` is the old
 * `packages/widget` it reads through `#legacy/*` until cutover.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const legacyPackageRoot = join(packageRoot, "../widget");
