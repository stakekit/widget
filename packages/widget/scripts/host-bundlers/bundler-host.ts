/**
 * A throwaway app with the built package installed, for the checks that
 * bundle it as a host does: through the package's `exports` and `sideEffects`.
 */
import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { packageRoot } from "../paths.ts";

/** Runs `use` with an app directory holding `files`, then removes it. */
export const withBundlerHost = async (
  files: Readonly<Record<string, string>>,
  use: (host: string) => Promise<void>
): Promise<void> => {
  // macOS links its temporary directory; bundlers report real paths.
  const host = await realpath(
    await mkdtemp(join(tmpdir(), "yield-widget-host-bundlers-"))
  );
  try {
    await mkdir(join(host, "node_modules/@stakekit"), { recursive: true });
    await symlink(
      packageRoot,
      join(host, "node_modules/@stakekit/widget"),
      "dir"
    );
    for (const [file, source] of Object.entries(files)) {
      await writeFile(join(host, file), source);
    }
    await use(host);
  } finally {
    await rm(host, { recursive: true, force: true });
  }
};
