import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readCleanBackendRevision } from "../../scripts/ledger-hw-app-ids/backend-revision";

let backendDir: string;

const git = (...args: ReadonlyArray<string>) =>
  execFileSync("git", ["-C", backendDir, ...args], { encoding: "utf8" });

beforeEach(() => {
  backendDir = mkdtempSync(path.join(tmpdir(), "ledger-hw-app-ids-"));
  git("init", "--quiet");
  mkdirSync(path.join(backendDir, "apps"));
  writeFileSync(path.join(backendDir, "apps/api.ts"), "export {};\n");
  git("add", ".");
  git(
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "-m",
    "initial"
  );
});

afterEach(() => {
  rmSync(backendDir, { force: true, recursive: true });
});

describe("readCleanBackendRevision", () => {
  it("names the commit of a clean checkout", async () => {
    await expect(readCleanBackendRevision(backendDir)).resolves.toBe(
      git("rev-parse", "HEAD").trim()
    );
  });

  it("refuses a change outside libs/chains", async () => {
    writeFileSync(
      path.join(backendDir, "apps/api.ts"),
      "export const a = 1;\n"
    );

    await expect(readCleanBackendRevision(backendDir)).rejects.toThrow(
      /not clean/
    );
  });

  it("refuses an untracked file", async () => {
    writeFileSync(path.join(backendDir, "scratch.ts"), "export {};\n");

    await expect(readCleanBackendRevision(backendDir)).rejects.toThrow(
      /not clean/
    );
  });
});
