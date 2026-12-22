/**
 * Adds the WRAP and UNWRAP action types to a Yield API spec that predates
 * them.
 *
 * Only a spec from a deployment of the backend branch
 * `eng-6116-yield-api-track-external-transaction-requests` (external
 * transaction requests) can lack them; the live spec has them. Delete this
 * file, its test and its use once that branch is merged and the live spec
 * lists `TransactionsController_reportExternalTransaction`.
 */
type JsonObject = Record<string, unknown>;

const wrapActionTypes = ["WRAP", "UNWRAP"];

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const valueAt = (value: unknown, path: ReadonlyArray<string>): unknown =>
  path.reduce<unknown>(
    (parent, key) => (isJsonObject(parent) ? parent[key] : undefined),
    value
  );

/**
 * Mutates `document` in place: every enum listing the same types as
 * `ActionDto.type` gains the missing ones. Throws when `ActionDto.type` lists
 * none, so a changed spec fails generation instead of losing the types.
 */
export const addWrapActionTypes = (document: unknown): void => {
  const listed = valueAt(document, [
    "components",
    "schemas",
    "ActionDto",
    "properties",
    "type",
    "enum",
  ]);
  if (!Array.isArray(listed) || listed.length === 0) {
    throw new Error(
      "The Yield API spec has no action types on ActionDto.type to add WRAP and UNWRAP to"
    );
  }
  const actionTypes: ReadonlyArray<unknown> = [...listed];
  const missing = wrapActionTypes.filter((type) => !actionTypes.includes(type));
  if (missing.length === 0) return;

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!isJsonObject(value)) return;
    const { enum: types } = value;
    if (
      Array.isArray(types) &&
      types.length === actionTypes.length &&
      actionTypes.every((type) => types.includes(type))
    ) {
      types.push(...missing);
    }
    for (const child of Object.values(value)) visit(child);
  };

  visit(document);
};
