import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * The commit a backend checkout is at. Generated Ledger app ids name that
 * commit, so the whole working tree, untracked files included, must match it.
 */
export const readCleanBackendRevision = async (
  backendDir: string
): Promise<string> => {
  const [{ stdout: commit }, { stdout: changes }] = await Promise.all([
    run("git", ["-C", backendDir, "rev-parse", "HEAD"]),
    run("git", [
      "-C",
      backendDir,
      "status",
      "--porcelain",
      "--untracked-files=all",
    ]),
  ]);
  if (changes.trim() !== "") {
    throw new Error(
      `The backend checkout at ${backendDir} is not clean; commit, stash or remove its changes, or use a clean checkout:\n${changes}`
    );
  }
  return commit.trim();
};
