import type {
  CallExpression,
  Node,
  ObjectLiteralExpression,
  PropertyAccessExpression,
} from "typescript/ast";
import {
  isCallExpression,
  isIdentifier,
  isObjectLiteralExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
} from "typescript/ast/is";
import type { API } from "typescript/sync";

type Annotation = Readonly<{
  call: CallExpression;
  access: PropertyAccessExpression;
  values: ObjectLiteralExpression;
}>;

const annotationOf = (node: Node): Annotation | undefined => {
  if (!isCallExpression(node)) return undefined;
  const { expression: access } = node;
  const [values] = node.arguments;
  return isPropertyAccessExpression(access) &&
    access.name.text === "annotate" &&
    values !== undefined &&
    isObjectLiteralExpression(values)
    ? { call: node, access, values }
    : undefined;
};

/**
 * `source` without the OpenAPI descriptions and examples in its schemas'
 * annotations, which every host would download. `identifier` and `expected`
 * stay: decode failures name them.
 */
export const stripAnnotationDocs = (api: API, source: string): string => {
  using lease = api.createSourceFile("generated.ts", source);
  const { sourceFile } = lease;
  const edits: Array<Readonly<{ start: number; end: number; text: string }>> =
    [];

  const visit = (node: Node): void => {
    const annotation = annotationOf(node);
    if (annotation) {
      const { call, access, values } = annotation;
      const kept = values.properties.filter(
        (property) =>
          !(
            isPropertyAssignment(property) &&
            isIdentifier(property.name) &&
            (property.name.text === "description" ||
              property.name.text === "examples")
          )
      );
      if (kept.length < values.properties.length) {
        edits.push(
          kept.length === 0
            ? // Everything after the annotated schema: `.annotate({ … })`.
              { start: access.expression.end, end: call.end, text: "" }
            : {
                start: values.getStart(sourceFile),
                end: values.end,
                text: `{ ${kept.map((property) => property.getText(sourceFile)).join(", ")} }`,
              }
        );
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);

  return edits
    .toSorted((left, right) => right.start - left.start)
    .reduce(
      (text, edit) =>
        `${text.slice(0, edit.start)}${edit.text}${text.slice(edit.end)}`,
      source
    );
};
