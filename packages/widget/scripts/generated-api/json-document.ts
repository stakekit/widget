export type JsonObject = Record<string, unknown>;

export const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Calls `visit`, which may change it, with each object in `value`, outer first. */
export const visitJsonObjects = (
  value: unknown,
  visit: (object: JsonObject) => void
): void => {
  if (Array.isArray(value)) {
    for (const item of value) visitJsonObjects(item, visit);
    return;
  }
  if (!isJsonObject(value)) return;
  visit(value);
  for (const child of Object.values(value)) visitJsonObjects(child, visit);
};
