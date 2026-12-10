import type { DateTime } from "effect";

/** The current time and the browser's zone, as pages present dates. */
export type PresentationTime = {
  readonly now: DateTime.Utc;
  readonly timeZone: DateTime.TimeZone;
};
