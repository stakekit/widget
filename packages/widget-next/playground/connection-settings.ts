/**
 * API key and API URL overrides, kept in this browser's localStorage rather
 * than the page link so shared links never carry keys. Empty means the env
 * default (`VITE_API_KEY`) or the widget's own default URL.
 */
import { Option, Schema } from "effect";

export const ConnectionSettingsSchema = Schema.Struct({
  apiKey: Schema.String,
  baseUrl: Schema.String,
  yieldsApiUrl: Schema.String,
  borrowApiUrl: Schema.String,
});

export type ConnectionSettings = typeof ConnectionSettingsSchema.Type;

/** The Host Configuration fields that come only from here, never from a link. */
export type ConnectionField = keyof ConnectionSettings;

export const connectionFields: ReadonlyArray<ConnectionField> = [
  "apiKey",
  "baseUrl",
  "yieldsApiUrl",
  "borrowApiUrl",
];

const storageKey = "sk-widget-next-playground:connection";

const decodeConnectionSettings = Schema.decodeUnknownOption(
  Schema.fromJsonString(ConnectionSettingsSchema)
);

const noConnectionOverrides: ConnectionSettings = {
  apiKey: "",
  baseUrl: "",
  yieldsApiUrl: "",
  borrowApiUrl: "",
};

// Storage can be blocked (privacy settings, sandboxed frames); the playground
// then runs on the env defaults instead of failing to start.
export const readConnectionSettings = (): ConnectionSettings => {
  try {
    return decodeConnectionSettings(
      localStorage.getItem(storageKey) ?? ""
    ).pipe(Option.getOrElse(() => noConnectionOverrides));
  } catch (error) {
    console.warn("[playground] Cannot read connection settings", error);
    return noConnectionOverrides;
  }
};

export const saveConnectionSettings = (settings: ConnectionSettings) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch (error) {
    console.warn("[playground] Cannot save connection settings", error);
  }
};
