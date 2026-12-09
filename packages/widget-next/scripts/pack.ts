/**
 * Installs the packed package the way a registry install would: `pnpm pack`
 * (so `files` and `exports` apply), then the tarball's contents extracted
 * into `directory`, replacing what was there. Run after `build`.
 */
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { packageRoot } from "./paths.ts";

const run = (command: string, args: ReadonlyArray<string>, cwd: string) => {
  const result = spawnSync(command, args, {
    cwd,
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
};

export const installPackedPackage = async (directory: string) => {
  const scratch = await mkdtemp(join(tmpdir(), "yield-widget-pack-"));
  try {
    const tarball = join(scratch, "package.tgz");
    run("pnpm", ["pack", "--out", tarball], packageRoot);
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    run(
      "tar",
      ["-xzf", tarball, "-C", directory, "--strip-components", "1"],
      scratch
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};
