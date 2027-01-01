import type { Translator } from "../translation/widget-translation.ts";

/** Whether the Rich Error Identity has Error Copy: a title and details. */
export const hasErrorCopy = (t: Translator["t"], identity: string) =>
  identity !== "" &&
  (["title", "details"] as const).every(
    (field) => t(`errors.${identity}.${field}`, { defaultValue: "" }) !== ""
  );
