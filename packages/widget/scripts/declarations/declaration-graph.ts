/**
 * Reads module specifiers from a `.d.ts` and resolves relative ones, for the
 * declaration checks (after the old package's `declaration-graph.ts`).
 */
import { access } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

import ts from "typescript";

export const declarationSpecifiers = (
  path: string,
  sourceText: string
): ReadonlySet<string> => {
  const source = ts.createSourceFile(
    path,
    sourceText,
    ts.ScriptTarget.Latest,
    true
  );
  const specifiers = new Set<string>();
  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.add(node.moduleSpecifier.text);
    }
    // A module augmentation depends on its target just like a type import.
    if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
      specifiers.add(node.name.text);
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      specifiers.add(node.argument.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const reference of source.typeReferenceDirectives) {
    specifiers.add(reference.fileName);
  }
  return specifiers;
};

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false
  );

/** The declaration file `specifier` names from `fromPath`, inside `root`. */
export const resolveDeclaration = async (
  root: string,
  fromPath: string,
  specifier: string
): Promise<string> => {
  const target = resolve(dirname(fromPath), specifier);
  const candidates = specifier.endsWith(".js")
    ? [target.replace(/\.js$/u, ".d.ts")]
    : [`${target}.d.ts`, join(target, "index.d.ts")];
  for (const candidate of candidates) {
    const inside = relative(root, candidate);
    if (inside.startsWith("..") || isAbsolute(inside)) {
      throw new Error(
        `${specifier} from ${relative(root, fromPath)} leaves ${root}`
      );
    }
    if (await exists(candidate)) return candidate;
  }
  throw new Error(
    `${specifier} from ${relative(root, fromPath)} has no declaration`
  );
};
