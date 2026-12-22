import { Effect, Option, Schema, SchemaTransformation } from "effect";

/** A field a wallet may send as anything; one of another type is left out. */
const tolerant = <S extends Schema.ConstraintDecoder<unknown>>(schema: S) =>
  Schema.optional(
    Schema.UndefinedOr(schema).pipe(
      Schema.catchDecoding(() => Effect.succeedSome(undefined))
    )
  );

const WalletErrorEnvelope = Schema.Struct({
  code: tolerant(Schema.Union([Schema.Number, Schema.String])),
  message: tolerant(Schema.String),
  name: tolerant(Schema.String),
  statusCode: tolerant(Schema.Number),
  /** What the error wraps: most use `cause`, the Solana and Tron adapters `error`. */
  cause: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
});
type WalletErrorFields = Omit<
  typeof WalletErrorEnvelope.Type,
  "cause" | "error"
>;

const decodeEnvelope = Schema.decodeUnknownOption(
  Schema.Union([
    WalletErrorEnvelope,
    // Some wallets reject with a bare string, which reads as a message.
    Schema.String.pipe(
      Schema.decodeTo(
        Schema.toType(WalletErrorEnvelope),
        SchemaTransformation.transform({
          decode: (message): typeof WalletErrorEnvelope.Type => ({ message }),
          encode: ({ message = "" }) => message,
        })
      )
    ),
  ])
);

/** Whether a wallet's error, or one it wraps, matches. */
export const someWalletError = (
  cause: unknown,
  matches: (error: WalletErrorFields) => boolean
): boolean => {
  const visited = new Set<unknown>();
  let current = cause;
  while (!visited.has(current)) {
    visited.add(current);
    const error = Option.getOrUndefined(decodeEnvelope(current));
    if (!error) return false;
    if (matches(error)) return true;
    current = error.cause ?? error.error;
  }
  return false;
};

/** How many wallets word a decline when they send another code or none. */
export const isDeclineMessage = (message: string): boolean =>
  /user (?:rejected|rejects|denied)|request rejected/i.test(message);

/** How wallets and their dialogs word a connect the user closed. */
export const isClosedConnectMessage = (message: string): boolean =>
  /connection request reset|(?:modal|user) closed/i.test(message);

/**
 * Whether a wallet's error shows the user declined the request, by the code
 * EIP-1193 (4001) or WalletConnect (5000) gives it. Each wallet family turns
 * its own wording into this code where it calls the wallet.
 */
export const isWalletRejection = (cause: unknown): boolean =>
  someWalletError(
    cause,
    ({ code }) => code === 4001 || code === "4001" || code === 5000
  );
