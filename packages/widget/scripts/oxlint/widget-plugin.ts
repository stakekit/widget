/**
 * Rules that need no type information: persistence, formatting, finance,
 * Module interface, suppression and test-isolation conventions. Ported from
 * the old package without its React Compiler rule (spec §3).
 */
import { moduleInterfaceGlobs } from "../architecture/module-map.ts";
import {
  excluding,
  type FileScope,
  isMemberPath,
  memberName,
  memberPath,
  type Node,
  type Rule,
  scopedRule,
  sourceAndTestFiles,
  sourceFiles,
  type Visitor,
} from "./rule.ts";

const globalObjects: Record<string, true> = { window: true, globalThis: true };

/** `object.name` or `object["name"]`. */
const readsProperty = (node: Node, name: string) =>
  node.type === "MemberExpression" &&
  (node.computed
    ? node.property.type === "Literal" && node.property.value === name
    : node.property.type === "Identifier" && node.property.name === name);

/** The method name of a `<receiver>.<name>(...)` call. */
const calledMethod = (node: Node): string | undefined =>
  node.type === "CallExpression" ? memberName(node.callee) : undefined;

/** A rule that reports each matching node of one type with a fixed message. */
const nodeRule = (
  scope: FileScope,
  message: string,
  visit: (report: (node: Node) => void) => Visitor
): Rule =>
  scopedRule(scope, (context) =>
    visit((node) => context.report({ node, message }))
  );

const noLocalStorage: Rule = nodeRule(
  sourceFiles,
  "Use the persistence service instead of localStorage.",
  (report) => ({
    MemberExpression(node) {
      const { object } = node;
      if (
        object.type === "Identifier" &&
        (object.name === "localStorage" ||
          (globalObjects[object.name] === true &&
            readsProperty(node, "localStorage")))
      ) {
        report(node);
      }
    },
  })
);

/** Exact decimals come from finance-owned constructors, not `BigNumber`. */
const noDirectBignumberConstruction: Rule = nodeRule(
  excluding(sourceFiles, ["src/domain/finance/**"]),
  "Construct exact decimals with finance-owned constructors instead of new BigNumber.",
  (report) => {
    const check = (node: Node & { callee: Node }) => {
      if (
        node.callee.type === "Identifier" &&
        node.callee.name === "BigNumber"
      ) {
        report(node);
      }
    };
    return { NewExpression: check, CallExpression: check };
  }
);

const dateFormatters: Record<string, true> = {
  "DateTime.format": true,
  "DateTime.formatLocal": true,
  "DateTime.formatUtc": true,
  "DateTime.formatIntl": true,
};

/** Display dates go through `formatDateTime`, which takes an explicit time zone. */
const noDirectDateFormat: Rule = nodeRule(
  excluding(sourceAndTestFiles, ["src/shared/lib/date.ts"]),
  "Format dates for display with formatDateTime from shared/lib/date, which requires an explicit time zone.",
  (report) => ({
    MemberExpression(node) {
      if (
        isMemberPath(node, dateFormatters) ||
        memberPath(node) === "Intl.DateTimeFormat"
      ) {
        report(node);
      }
    },
  })
);

/** Display numbers go through `shared/lib/number-format`, which takes the Widget language. */
const noDirectNumberFormat: Rule = nodeRule(
  excluding(sourceAndTestFiles, ["src/shared/lib/number-format.ts"]),
  "Format numbers for display with shared/lib/number-format, which takes the Widget language explicitly.",
  (report) => ({
    CallExpression(node) {
      if (calledMethod(node) === "toFormat") {
        report(node);
      }
    },
    MemberExpression(node) {
      if (memberPath(node) === "Intl.NumberFormat") {
        report(node);
      }
    },
  })
);

/** Financial domain fields decode with exact schemas, not `Schema.FiniteFromString`. */
const noFinancialFiniteFromString: Rule = nodeRule(
  {
    files: ["earn", "action", "borrow", "portfolio", "finance"].map(
      (domain) => `src/domain/${domain}/**/*.ts`
    ),
  },
  "Decode financial fields with ExactDecimal or ExactBaseUnitAmount, not Schema.FiniteFromString.",
  (report) => ({
    MemberExpression(node) {
      if (memberPath(node) === "Schema.FiniteFromString") {
        report(node);
      }
    },
  })
);

/** `export type { A }` and `export { type A }` without a `from` re-export a type away from its source. */
const noSourceLessTypeExport: Rule = nodeRule(
  {
    files: sourceFiles.files,
    ignores: ["src/index.ts", "src/define.ts"],
  },
  "Export local types at their definition and import external types from their defining module.",
  (report) => ({
    ExportNamedDeclaration(node) {
      const [first] = node.specifiers;
      if (
        node.source === null &&
        first !== undefined &&
        (node.exportKind === "type" || first.exportKind === "type")
      ) {
        report(node);
      }
    },
  })
);

/**
 * `.toNumber()` stays in the representation modules and in
 * `toRepresentationNumber`, the one conversion everything else uses.
 */
const noTonumberOutsideRepresentation: Rule = nodeRule(
  excluding(sourceFiles, [
    "src/domain/finance/exact.ts",
    "src/shared/lib/formatters.ts",
    "src/shared/lib/number-format.ts",
  ]),
  "Convert exact values to number only in representation or chart adapters.",
  (report) => ({
    CallExpression(node) {
      if (calledMethod(node) === "toNumber" && node.arguments.length === 0) {
        report(node);
      }
    },
  })
);

const identifierKey =
  /^(?:id|network|hash|address|\w*(?:Id|Key|Address|Hash|Network))$/;

const unbrandedStrings: Record<string, true> = {
  "Schema.String": true,
  "Schema.NonEmptyString": true,
};

const optionalWrappers: Record<string, true> = {
  "Schema.optional": true,
  "Schema.optionalKey": true,
  "Schema.NullOr": true,
  "Schema.UndefinedOr": true,
  "Schema.NullishOr": true,
  "Schema.OptionFromNullOr": true,
  "Schema.OptionFromOptional": true,
  "Schema.OptionFromOptionalKey": true,
  "Schema.OptionFromUndefinedOr": true,
  "Schema.OptionFromNullishOr": true,
};

/** `Schema.String`, or an optional/nullable `Schema` wrapper whose first argument is one. */
const isUnbrandedSchema = (node: Node) =>
  isMemberPath(node, unbrandedStrings) ||
  (node.type === "CallExpression" &&
    isMemberPath(node.callee, optionalWrappers) &&
    node.arguments[0] !== undefined &&
    isMemberPath(node.arguments[0], unbrandedStrings));

const keyName = (key: Node): string | undefined => {
  if (key.type === "Identifier") {
    return key.name;
  }
  return key.type === "Literal" && typeof key.value === "string"
    ? key.value
    : undefined;
};

/** Identifier-like domain fields use a brand or literal union, not a bare string schema. */
const noUnbrandedDomainIdentifier: Rule = nodeRule(
  { files: ["src/domain/**/*.ts"] },
  "Use a brand (`Schema.NonEmptyString.pipe(Schema.brand(...))`) or a literal union for identifier-like domain fields, not an unbranded string schema.",
  (report) => ({
    Property(node) {
      const name = node.computed ? undefined : keyName(node.key);
      if (
        node.parent.type === "ObjectExpression" &&
        name !== undefined &&
        identifierKey.test(name) &&
        isUnbrandedSchema(node.value)
      ) {
        report(node);
      }
    },
  })
);

/** Module interfaces list their exports by name. */
const noWildcardModuleInterfaceExport: Rule = nodeRule(
  { files: moduleInterfaceGlobs },
  "Module interfaces must use explicit named exports.",
  (report) => ({ ExportAllDeclaration: report })
);

/** Value re-exports stay in Module interfaces and public entrypoints. */
const noBarrelFile: Rule = nodeRule(
  {
    files: ["src/**"],
    ignores: ["src/index.ts", "src/define.ts", ...moduleInterfaceGlobs],
  },
  "Barrel re-exports are reserved for Module interfaces; import from the defining module.",
  (report) => ({
    ExportAllDeclaration(node) {
      if (node.exportKind !== "type") {
        report(node);
      }
    },
    ExportNamedDeclaration(node) {
      if (
        node.source !== null &&
        node.exportKind !== "type" &&
        node.specifiers.some((specifier) => specifier.exportKind !== "type")
      ) {
        report(node);
      }
    },
  })
);

const disableDirective =
  /^\s*(?:eslint|oxlint)-disable(?:-line|-next-line)?(?:\s|$)/u;
const reasonSeparator = /\s-{2,}\s/u;

/** A disable directive without named rules or without a `-- reason`. */
const isBlanketDisable = (comment: string) => {
  const directive = disableDirective.exec(comment);
  if (directive === null) {
    return false;
  }
  const separator = reasonSeparator.exec(comment);
  const rules = comment.slice(directive[0].length, separator?.index).trim();
  const reason =
    separator === null
      ? ""
      : comment.slice(separator.index + separator[0].length).trim();
  return rules === "" || reason === "";
};

/** Suppressions name their rules and say why. */
const noBlanketDisable: Rule = scopedRule(
  {
    files: ["**/*.ts"],
    ignores: ["src/generated/**"],
  },
  (context) => ({
    Program() {
      for (const comment of context.sourceCode.getAllComments()) {
        if (isBlanketDisable(comment.value)) {
          context.report({
            node: comment,
            message: "Suppress named rules and give the reason after `--`.",
          });
        }
      }
    },
  })
);

const moduleMocks: Record<string, true> = {
  "vi.mock": true,
  "vi.doMock": true,
};

/** Node unit tests share workers; module mocks stay in isolated files. */
const noModuleMockInSharedTest: Rule = nodeRule(
  {
    files: ["tests/**/*.test.ts"],
    ignores: ["tests/**/*.isolated.test.*", "tests/**/*.browser.test.*"],
  },
  "Node test files share workers, so a module mock leaks into later files. Inject the dependency through a Layer, or move the mock to a *.isolated.test.* file.",
  (report) => ({
    CallExpression(node) {
      if (isMemberPath(node.callee, moduleMocks)) report(node);
    },
  })
);

// Built-ins newer than the browser floor (README: Safari 17, Chrome 114,
// Firefox 125), with the first release of each that has them. The Set
// methods are matched by name; `union`, `intersection` and `difference` are
// left out, as Effect modules (`HashSet`, `Record`, `Route`) share those.
const staticsAboveFloor: Record<string, true> = {
  "Promise.withResolvers": true, // Safari 17.4, Chrome 119
  "Promise.try": true, // Safari 18.2, Chrome 128
  "Map.groupBy": true, // Safari 17.4, Chrome 117
  "Object.groupBy": true, // Safari 17.4, Chrome 117
  "Array.fromAsync": true, // Chrome 121
  "URL.canParse": true, // Safari 17, Chrome 120
  "URL.parse": true, // Safari 18, Chrome 126
  "AbortSignal.any": true, // Safari 17.4, Chrome 116
  "Iterator.from": true, // Safari 18.4, Chrome 122, Firefox 131
  "RegExp.escape": true, // Safari 18.2, Chrome 136, Firefox 134
};
const setMethodsAboveFloor: Record<string, true> = {
  // Chrome 122, Firefox 127
  isSubsetOf: true,
  isSupersetOf: true,
  isDisjointFrom: true,
  symmetricDifference: true,
};

/** `src` runs in the host's browser, down to the floor the README states. */
const noApiAboveBrowserFloor: Rule = nodeRule(
  sourceFiles,
  "This API is newer than the browser floor (README: Safari 17, Chrome 114, Firefox 125); use an older equivalent.",
  (report) => ({
    MemberExpression(node) {
      if (
        isMemberPath(node, staticsAboveFloor) ||
        setMethodsAboveFloor[memberName(node) ?? ""] === true
      ) {
        report(node);
      }
    },
  })
);

export default {
  meta: { name: "widget" },
  rules: {
    "no-api-above-browser-floor": noApiAboveBrowserFloor,
    "no-barrel-file": noBarrelFile,
    "no-blanket-disable": noBlanketDisable,
    "no-direct-bignumber-construction": noDirectBignumberConstruction,
    "no-direct-date-format": noDirectDateFormat,
    "no-direct-number-format": noDirectNumberFormat,
    "no-financial-finite-from-string": noFinancialFiniteFromString,
    "no-local-storage": noLocalStorage,
    "no-module-mock-in-shared-test": noModuleMockInSharedTest,
    "no-source-less-type-export": noSourceLessTypeExport,
    "no-tonumber-outside-representation": noTonumberOutsideRepresentation,
    "no-unbranded-domain-identifier": noUnbrandedDomainIdentifier,
    "no-wildcard-module-interface-export": noWildcardModuleInterfaceExport,
  },
};
