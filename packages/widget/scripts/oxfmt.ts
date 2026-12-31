/**
 * Formats files a widget generator wrote with the repository's oxfmt, so the
 * committed output matches `pnpm format`.
 */
import { spawn } from "node:child_process";
import path from "node:path";

import { repositoryRoot, packageRoot } from "./paths.ts";

const oxfmtBin = path.join(
  repositoryRoot,
  "node_modules/.bin",
  `oxfmt${process.platform === "win32" ? ".CMD" : ""}`
);

export const formatWithOxfmt = (files: ReadonlyArray<string>) => {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const child = spawn(
    oxfmtBin,
    files.map((file) => path.relative(packageRoot, file)),
    { cwd: packageRoot, stdio: "inherit" }
  );
  child.on("error", reject);
  child.on("exit", (code) =>
    code === 0 ? resolve() : reject(new Error(`oxfmt exited with ${code}`))
  );
  return promise;
};
