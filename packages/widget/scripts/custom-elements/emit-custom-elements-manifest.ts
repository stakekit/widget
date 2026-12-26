/**
 * Generate the Custom Elements Manifest from the declarations hosts receive.
 * Only the attribute names live outside those types: use the element's actual
 * attribute decoders rather than inferring them from property names.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { SyntaxKind } from "typescript/ast";
import { isSetAccessorDeclaration } from "typescript/ast/is";
import {
  API,
  ModuleKind,
  ModuleResolutionKind,
  ScriptTarget,
  SymbolFlags,
  TypeFormatFlags,
  type Symbol,
  type Type,
} from "typescript/sync";

import pkg from "../../package.json" with { type: "json" };
import { attributes } from "../../src/app/element/attributes.ts";
import { packageRoot } from "../paths.ts";

const tagName = "yield-widget";
const className = "YieldWidgetElement";
const rootModule = pkg.exports["."].default;
const defineModule = pkg.exports["./define"].default;
const entry = join(packageRoot, pkg.exports["."].types);

using api = new API({ cwd: packageRoot });
using program = api.createProgram([entry], {
  exactOptionalPropertyTypes: true,
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  noEmit: true,
  strict: true,
  target: ScriptTarget.ES2022,
  types: [],
});
const { checker } = program.getProject();
const rootSymbol = checker.getSymbolOfSourceFile(entry);
if (!rootSymbol) throw new Error(`Missing declaration entry ${entry}.`);

const rootExports = checker.getExportsOfModule(rootSymbol).map((symbol) => ({
  name: symbol.name,
  symbol:
    symbol.flags & SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol,
}));

const contract = (name: string) => {
  const exported = rootExports.find((item) => item.name === name);
  if (!exported) throw new Error(`Missing package export ${name}.`);
  return checker.getDeclaredTypeOfSymbol(exported.symbol);
};

const element = contract(className);
const elementSymbol = element.getSymbol();
if (!elementSymbol) throw new Error(`Missing symbol of ${className}.`);
const constructor = contract("YieldWidgetElementConstructor");
const eventMap = contract("YieldWidgetEventMap");
const dom = checker.resolveName("HTMLElement", SymbolFlags.Type);
if (!dom) throw new Error("Missing DOM declarations.");
const htmlElement = checker.getDeclaredTypeOfSymbol(dom);
const members = element
  .getProperties()
  .filter(({ name }) => !htmlElement.getProperty(name));

const text = (type: Type) => ({
  text: checker.typeToString(
    type,
    undefined,
    TypeFormatFlags.NoTruncation |
      TypeFormatFlags.UseAliasDefinedOutsideCurrentScope
  ),
});

const describe = (symbol: Symbol) => ({
  name: symbol.name,
  description: symbol.getDocumentationComment(checker),
});

const property = (symbol: Symbol) => ({
  ...describe(symbol),
  type: text(checker.getTypeOfSymbol(symbol)),
});

const attributeByField = new Map<string, string>(
  Object.entries(attributes).map(([name, { field }]) => [field, name] as const)
);
const fields = members
  .filter((member) => !(member.flags & SymbolFlags.Method))
  .map((member) => {
    // `config` reads a partial snapshot but accepts a complete configuration.
    const setter = member.declarations
      .find(({ kind }) => kind === SyntaxKind.SetAccessor)
      ?.resolve();
    const input =
      setter && isSetAccessorDeclaration(setter)
        ? setter.parameters[0]?.type
        : undefined;
    const type = input
      ? checker.getTypeFromTypeNode(input)
      : checker.getTypeOfSymbol(member);
    return {
      kind: "field",
      ...describe(member),
      attribute: attributeByField.get(member.name),
      type: text(type),
    };
  });

const methods = members
  .filter((member) => member.flags & SymbolFlags.Method)
  .map((member) => {
    const [signature] = checker.getTypeOfSymbol(member).getCallSignatures();
    if (!signature) throw new Error(`Missing signature for ${member.name}.`);
    return {
      kind: "method",
      ...describe(member),
      parameters: signature.getParameters().map(property),
      return: { type: text(signature.getReturnType()) },
    };
  });

const statics = constructor
  .getProperties()
  .filter(({ name }) => name !== "prototype")
  .map((member) => ({
    kind: "field",
    static: true,
    readonly: true,
    ...property(member),
  }));

const attributeEntries = Array.from(attributeByField, ([fieldName, name]) => {
  const member = element.getProperty(fieldName);
  if (!member) throw new Error(`${name} targets unknown field ${fieldName}.`);
  return {
    ...describe(member),
    name,
    fieldName,
    type: text(checker.getNonNullableType(checker.getTypeOfSymbol(member))),
  };
});

/** `@slot name - description` and `@csspart name - description`. */
const documented = (tag: string) =>
  elementSymbol
    .getJsDocTags(checker)
    .filter(({ name }) => name === tag)
    .map(({ text = "" }) => {
      const [name, description] = text.split(" - ");
      if (!name || !description) throw new Error(`Invalid @${tag} tag.`);
      return { name, description };
    });

const rootDeclarations = rootExports
  .filter(({ symbol }) => symbol.flags & SymbolFlags.Value)
  .map(({ name, symbol }) => {
    const [signature] = checker.getTypeOfSymbol(symbol).getCallSignatures();
    const declaration = { ...describe(symbol), name };
    return signature
      ? {
          ...declaration,
          kind: "function",
          return: { type: text(signature.getReturnType()) },
        }
      : { ...declaration, kind: "variable" };
  });

const manifest = {
  schemaVersion: "2.1.0",
  modules: [
    {
      kind: "javascript-module",
      path: defineModule,
      summary: `${pkg.name}/define: defines <${tagName}> on import.`,
      declarations: [
        {
          kind: "class",
          ...describe(elementSymbol),
          customElement: true,
          tagName,
          superclass: { name: "HTMLElement", package: "global:" },
          members: [...fields, ...methods, ...statics],
          attributes: attributeEntries,
          events: eventMap.getProperties().map(property),
          slots: documented("slot"),
          cssParts: documented("csspart"),
        },
      ],
      exports: [
        {
          kind: "custom-element-definition",
          name: tagName,
          declaration: { name: className, module: defineModule },
        },
      ],
    },
    {
      kind: "javascript-module",
      path: rootModule,
      summary: `${pkg.name}: the side-effect-free root.`,
      declarations: rootDeclarations,
      exports: rootDeclarations.map(({ name }) => ({
        kind: "js",
        name,
        declaration: { name, module: rootModule },
      })),
    },
  ],
};

await writeFile(
  join(packageRoot, pkg.customElements),
  `${JSON.stringify(manifest, null, 2)}\n`
);
console.log(`[custom-elements] wrote ${pkg.customElements}`);
