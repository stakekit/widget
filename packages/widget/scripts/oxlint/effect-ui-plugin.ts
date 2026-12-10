/**
 * Effect UI rules (spec §3, §6): no React or Atoms,
 * `effect/ui` only where components live (and Route and Router in
 * services/navigation, Query in queries), Commands beside their components,
 * none of the kit parts that fail inside the widget's shadow root, and a
 * JSON form for every declared Schema, which the DevTools encode values to.
 */
import {
  excluding,
  inScope,
  isMemberPath,
  memberPath,
  type Node,
  type Rule,
  scopedRule,
  sourceFiles,
} from "./rule.ts";

type NodeOf<Type extends Node["type"]> = Extract<Node, { type: Type }>;
type ModuleNode =
  | NodeOf<"ImportDeclaration">
  | NodeOf<"ExportNamedDeclaration">
  | NodeOf<"ExportAllDeclaration">
  | NodeOf<"ImportExpression">;

/** Where components live: their files may run Commands and import effect/ui. */
const componentFiles = [
  "src/ui/**",
  "src/features/**/components/**",
  "src/layouts/**",
  "src/app/**",
];

/** `import … from`, `export … from` and `import(…)` with a static specifier. */
const moduleSpecifierVisitor = (
  visit: (specifier: string, node: ModuleNode) => void
) => ({
  ImportDeclaration(node: NodeOf<"ImportDeclaration">) {
    visit(node.source.value, node);
  },
  ExportNamedDeclaration(node: NodeOf<"ExportNamedDeclaration">) {
    if (node.source !== null) visit(node.source.value, node);
  },
  ExportAllDeclaration(node: NodeOf<"ExportAllDeclaration">) {
    visit(node.source.value, node);
  },
  ImportExpression(node: NodeOf<"ImportExpression">) {
    if (
      node.source.type === "Literal" &&
      typeof node.source.value === "string"
    ) {
      visit(node.source.value, node);
    }
  },
});

/**
 * React, React DOM, the React bindings the wallet stack ships beside its
 * framework-free cores (wagmi over `@wagmi/core`, and its
 * `@tanstack/react-query` peer), and Atoms.
 */
const reactOrAtomModule =
  /^(?:react|react-dom|wagmi|@tanstack\/react-query|@effect\/atom-react)(?:\/|$)|^effect\/reactivity\/Atom/u;

/**
 * No React, React DOM, React binding or Atom module anywhere in the package,
 * except the test host pages built with React dialog libraries.
 */
const noReactOrAtomImport: Rule = scopedRule(
  {
    files: ["**/*.ts", "**/*.tsx"],
    ignores: ["tests/journeys/support/react-hosts/**"],
  },
  (context) =>
    moduleSpecifierVisitor((specifier, node) => {
      if (reactOrAtomModule.test(specifier)) {
        context.report({
          node,
          message:
            "The widget renders with Effect UI and keeps state in component Models and services: no React, React DOM, React bindings (wagmi: use @wagmi/core) or Atom imports.",
        });
      }
    })
);

/** `Command.Service` only in component files. */
const commandServiceInComponentFiles: Rule = scopedRule(
  excluding(sourceFiles, componentFiles),
  (context) => ({
    MemberExpression(node) {
      if (memberPath(node) === "Command.Service") {
        context.report({
          node,
          message:
            "A Command.Service lives in the file of the component that runs it (`ui/`, a Feature's `components/`, `layouts/`, `app/`). Services expose operations; a model stays plain TypeScript.",
        });
      }
    },
  })
);

const effectUiModule = /^effect\/ui(?:\/|$)/u;
/** Where else `effect/ui` may be imported, and which names. */
const scopedImports: ReadonlyArray<{
  readonly files: ReadonlyArray<string>;
  readonly names: Record<string, true>;
}> = [
  {
    files: ["src/services/navigation/**"],
    names: { Route: true, Router: true },
  },
  { files: ["src/queries/**"], names: { Query: true } },
  // A Feature's main interface holds its shared keys (ADR 0007).
  { files: ["src/features/*/index.ts"], names: { Component: true } },
];

/** Only `import { … } from "effect/ui"` of `allowed` names, type-only or not. */
const importsOnly = (
  allowed: Record<string, true>,
  specifier: string,
  node: ModuleNode
) =>
  specifier === "effect/ui" &&
  node.type === "ImportDeclaration" &&
  node.specifiers.length > 0 &&
  node.specifiers.every(
    (entry) =>
      entry.type === "ImportSpecifier" &&
      entry.imported.type === "Identifier" &&
      allowed[entry.imported.name] === true
  );

/**
 * `effect/ui` only where components live, routing in services/navigation and
 * `Query` in queries.
 */
const effectUiImportScope: Rule = scopedRule(
  excluding(sourceFiles, componentFiles),
  (context) => {
    const allowed = scopedImports.find((scope) =>
      inScope(context.filename, { files: scope.files })
    )?.names;
    return moduleSpecifierVisitor((specifier, node) => {
      if (
        effectUiModule.test(specifier) &&
        !(allowed && importsOnly(allowed, specifier, node))
      ) {
        context.report({
          node,
          message:
            "Only the Design System, Feature components, Layouts, the root, services/navigation (Route and Router only), queries (Query only) and a Feature's index.ts (Component only, for shared keys) import effect/ui.",
        });
      }
    });
  }
);

const unsupportedKitOptions: Record<string, true> = {
  inputInPopup: true,
  allowWheelScrub: true,
};

const isFalse = (node: Node) => node.type === "Literal" && node.value === false;

/**
 * No kit Menu, Combobox with its input in the popup, or NumberField wheel:
 * `tests/ui/kit-shadow-root.browser.test.ts` holds the kit gap.
 */
const noUnsupportedKitPart: Rule = scopedRule(sourceFiles, (context) => {
  const message =
    "Menu, a Combobox with its input in the popup, and NumberField wheel scrubbing do not work inside the widget's shadow root (spec §6). Use Select, Popover or a Combobox with its input in the trigger.";
  return {
    ImportDeclaration(node) {
      if (
        node.source.value === "effect/ui/kit" &&
        node.specifiers.some(
          (entry) =>
            entry.type === "ImportSpecifier" &&
            entry.imported.type === "Identifier" &&
            entry.imported.name.startsWith("Menu")
        )
      ) {
        context.report({ node, message });
      }
    },
    Property(node) {
      if (
        !node.computed &&
        !node.shorthand &&
        node.key.type === "Identifier" &&
        unsupportedKitOptions[node.key.name] === true &&
        !isFalse(node.value)
      ) {
        context.report({ node, message });
      }
    },
  };
});

const declaringSchema: Record<string, true> = {
  "Schema.declare": true,
  "Schema.instanceOf": true,
};

/** Whether an annotations argument is an object literal with `toCodecJson`. */
const hasToCodecJson = (node: Node | undefined) =>
  node?.type === "ObjectExpression" &&
  node.properties.some(
    (property) =>
      property.type === "Property" &&
      !property.computed &&
      property.key.type === "Identifier" &&
      property.key.name === "toCodecJson"
  );

/**
 * `Schema.declare` and `Schema.instanceOf` give a `toCodecJson` annotation:
 * Effect UI's DevTools encode props, Models, messages, shared values and
 * query results to JSON, and a value without a JSON form logs "failed to
 * encode". The widget's source and the playground, which the DevTools
 * inspect.
 */
const schemaJsonForm: Rule = scopedRule(
  {
    files: [...sourceFiles.files, "playground/**/*.ts"],
    ignores: ["src/generated/**"],
  },
  (context) => ({
    CallExpression(node) {
      const [, annotations] = node.arguments;
      if (
        isMemberPath(node.callee, declaringSchema) &&
        !hasToCodecJson(annotations)
      ) {
        context.report({
          node,
          message:
            "A declared Schema needs a JSON form, which Effect UI's DevTools encode values to: give it a `toCodecJson` annotation, use a Schema of its data, or `held`/`opaque` from `shared/effect/held-schema.ts`.",
        });
      }
    },
  })
);

export default {
  meta: { name: "effect-ui" },
  rules: {
    "command-service-in-component-files": commandServiceInComponentFiles,
    "effect-ui-import-scope": effectUiImportScope,
    "no-react-or-atom-import": noReactOrAtomImport,
    "no-unsupported-kit-part": noUnsupportedKitPart,
    "schema-json-form": schemaJsonForm,
  },
};
