/**
 * OpenAPI and generated-source checks shared by `gen:api` and the schema
 * safety script.
 */
import path from "node:path";

import type { Expression, Node, SourceFile } from "typescript/ast";
import {
  isArrayLiteralExpression,
  isCallExpression,
  isExpression,
  isObjectLiteralExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isStringLiteral,
} from "typescript/ast/is";
import type { API } from "typescript/sync";

import { packageRoot } from "../paths.ts";

type JsonObject = Record<string, unknown>;

type GeneratedSchemaIssue = {
  readonly column: number;
  readonly line: number;
  readonly message: string;
};

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isUnboundedObjectSchema = (value: unknown): value is JsonObject => {
  if (!isJsonObject(value) || value.type !== "object") return false;
  if (value.additionalProperties !== undefined) return false;

  return (
    value.properties === undefined ||
    (isJsonObject(value.properties) &&
      Object.keys(value.properties).length === 0)
  );
};

/**
 * OpenAPI objects allow additional properties unless explicitly disabled.
 * openapigen closes object schemas when the keyword is omitted, which turns
 * arbitrary object members in unions into `Schema.Struct({})`.
 */
export const normalizeOpenApiUnionObjects = (document: unknown): number => {
  let normalizedCount = 0;

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!isJsonObject(value)) return;

    for (const unionKeyword of ["oneOf", "anyOf"] as const) {
      const members = value[unionKeyword];
      if (!Array.isArray(members)) continue;

      for (const member of members) {
        if (!isUnboundedObjectSchema(member)) continue;
        member.additionalProperties = true;
        normalizedCount += 1;
      }
    }

    for (const child of Object.values(value)) visit(child);
  };

  visit(document);
  return normalizedCount;
};

export const normalizeGeneratedTypeOnlySource = (sourceText: string): string =>
  sourceText.replaceAll("Schema.Json", "unknown");

const unwrapSchemaMember = (expression: Expression): Expression => {
  let current = expression;

  while (
    isCallExpression(current) &&
    isPropertyAccessExpression(current.expression) &&
    (current.expression.name.text === "annotate" ||
      current.expression.name.text === "pipe")
  ) {
    current = current.expression.expression;
  }

  return current;
};

const schemaMemberName = (expression: Expression): string | undefined => {
  const current = unwrapSchemaMember(expression);

  if (
    isPropertyAccessExpression(current) &&
    current.expression.getText() === "Schema"
  ) {
    return current.name.text;
  }

  if (
    isCallExpression(current) &&
    isPropertyAccessExpression(current.expression) &&
    current.expression.expression.getText() === "Schema"
  ) {
    return current.expression.name.text;
  }

  return undefined;
};

const isEmptyStruct = (expression: Expression): boolean => {
  const current = unwrapSchemaMember(expression);
  if (!isCallExpression(current)) return false;
  if (!isPropertyAccessExpression(current.expression)) return false;
  if (current.expression.expression.getText() !== "Schema") return false;
  if (current.expression.name.text !== "Struct") return false;

  const fields = current.arguments[0];
  return (
    fields !== undefined &&
    isObjectLiteralExpression(fields) &&
    fields.properties.length === 0
  );
};

const isOneOfOptions = (expression: Expression | undefined): boolean => {
  if (!expression || !isObjectLiteralExpression(expression)) return false;

  return expression.properties.some(
    (property) =>
      isPropertyAssignment(property) &&
      property.name.getText() === "mode" &&
      isStringLiteral(property.initializer) &&
      property.initializer.text === "oneOf"
  );
};

const overlappingPrimitiveMembers = new Set([
  "BigInt",
  "Boolean",
  "Literal",
  "Literals",
  "Number",
  "String",
]);

export const findUnsafeGeneratedSchemaUnions = (
  sourceFile: SourceFile
): ReadonlyArray<GeneratedSchemaIssue> => {
  const issues: GeneratedSchemaIssue[] = [];

  const visit = (node: Node): void => {
    if (
      isCallExpression(node) &&
      isPropertyAccessExpression(node.expression) &&
      node.expression.expression.getText() === "Schema" &&
      node.expression.name.text === "Union"
    ) {
      const membersArgument = node.arguments[0];
      if (membersArgument && isArrayLiteralExpression(membersArgument)) {
        const members = membersArgument.elements;
        const emptyStruct = members.find(
          (member): member is Expression =>
            isExpression(member) && isEmptyStruct(member)
        );
        const hasOverlappingPrimitive = members.some(
          (member) =>
            isExpression(member) &&
            overlappingPrimitiveMembers.has(schemaMemberName(member) ?? "")
        );

        if (
          emptyStruct &&
          (hasOverlappingPrimitive || isOneOfOptions(node.arguments[1]))
        ) {
          const position = sourceFile.getLineAndCharacterOfPosition(
            emptyStruct.getStart(sourceFile)
          );
          issues.push({
            column: position.character + 1,
            line: position.line + 1,
            message:
              "Unsafe empty object member in Schema.Union; generate Schema.Record(Schema.String, Schema.Unknown) for an arbitrary object",
          });
        }
      }
    }

    node.forEachChild(visit);
  };

  visit(sourceFile);
  return issues;
};

const generatedSchemaFiles = [
  "src/generated/api/borrow.ts",
  "src/generated/api/legacy-schema.ts",
  "src/generated/api/yield-schema.ts",
];

/** Fails when a generated schema file has an unsafe `Schema.Union` member. */
export const assertGeneratedSchemasSafe = (api: API): void => {
  const diagnostics = generatedSchemaFiles.flatMap((relativePath) => {
    using file = api.createSourceFileFromFile(
      path.join(packageRoot, relativePath)
    );
    return findUnsafeGeneratedSchemaUnions(file.sourceFile).map(
      (issue) =>
        `${relativePath}:${issue.line}:${issue.column} ${issue.message}`
    );
  });

  if (diagnostics.length > 0) {
    throw new Error(
      `Generated schema safety check failed:\n${diagnostics.join("\n")}`
    );
  }
};
