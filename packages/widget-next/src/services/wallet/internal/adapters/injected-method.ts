import { Schema } from "effect";

/**
 * A method of an object a wallet extension injects into the page. Check
 * injected objects against structs of these with `Schema.is` rather than
 * decoding them: the methods must run on the injected object itself.
 */
export const InjectedMethod = Schema.declare(
  (input: unknown): input is (...args: ReadonlyArray<unknown>) => unknown =>
    typeof input === "function"
);
