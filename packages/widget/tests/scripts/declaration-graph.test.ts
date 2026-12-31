import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { API } from "typescript/sync";
import { describe, expect, it } from "vitest";

import {
  declarationSpecifiers,
  resolveDeclaration,
} from "../../scripts/declarations/declaration-graph.ts";

describe("declaration graph", () => {
  it("collects imports, exports, type queries and module augmentations", () => {
    using api = new API();
    using declaration = api.createSourceFile(
      "entry.d.ts",
      `
        import type { Foo } from "./foo";
        export { Bar } from "./bar";
        type Baz = import("./baz").Baz;
        declare module "react" { namespace JSX { interface IntrinsicElements {} } }
        declare global { interface HTMLElementTagNameMap {} }
      `
    );

    expect([...declarationSpecifiers(declaration.sourceFile)].sort()).toEqual([
      "./bar",
      "./baz",
      "./foo",
      "react",
    ]);
  });

  it("resolves an extensionless specifier to its .d.ts file", async () => {
    const declarationRoot = await mkdtemp(join(tmpdir(), "declaration-graph-"));

    try {
      await writeFile(join(declarationRoot, "from.d.ts"), "export {};\n");
      await writeFile(join(declarationRoot, "target.d.ts"), "export {};\n");

      await expect(
        resolveDeclaration(
          declarationRoot,
          join(declarationRoot, "from.d.ts"),
          "./target"
        )
      ).resolves.toBe(join(declarationRoot, "target.d.ts"));
    } finally {
      await rm(declarationRoot, { force: true, recursive: true });
    }
  });

  it("rejects a specifier that leaves the declaration root", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "declaration-graph-"));
    const declarationRoot = join(workspace, "types");

    try {
      await mkdir(declarationRoot);
      await writeFile(join(declarationRoot, "from.d.ts"), "export {};\n");
      await writeFile(join(workspace, "outside.d.ts"), "export {};\n");

      await expect(
        resolveDeclaration(
          declarationRoot,
          join(declarationRoot, "from.d.ts"),
          "../outside"
        )
      ).rejects.toThrow(/leaves/);
    } finally {
      await rm(workspace, { force: true, recursive: true });
    }
  });
});
