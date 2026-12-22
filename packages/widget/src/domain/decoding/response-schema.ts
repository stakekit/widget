import {
  Array as EArray,
  Effect,
  Option,
  Result,
  Schema,
  SchemaGetter,
} from "effect";

import {
  logDecodeFieldRejection,
  logDecodeRejection,
} from "./decode-diagnostics.ts";

type CollectionResponseSchemaOptions = {
  readonly operation: string;
  readonly identifier?: Schema.ConstraintDecoder<PropertyKey>;
};

type ArrayResponseSchemaOptions = CollectionResponseSchemaOptions & {
  /**
   * Entries outside the widget's supported set are expected and skipped
   * without a rejection diagnostic. Supported entries that fail to decode are
   * still rejected and reported.
   */
  readonly isSupported?: (input: unknown) => boolean;
};

const decodeIdentifier = (
  schema: Schema.ConstraintDecoder<PropertyKey> | undefined,
  input: unknown
) => {
  if (!schema) return undefined;

  const result = Schema.decodeUnknownResult(schema)(input);
  return Result.isSuccess(result) ? String(result.success) : undefined;
};

/** Each entry decoded on its own, in order: its item, or the input rejected. */
const decodeEntries = <Item extends Schema.ConstraintDecoder<unknown>>(
  item: Item,
  options: ArrayResponseSchemaOptions,
  inputs: ReadonlyArray<unknown>
) =>
  Effect.forEach(
    inputs,
    (
      input,
      index
    ): Effect.Effect<Option.Option<Result.Result<Item["Type"], unknown>>> => {
      if (options.isSupported && !options.isSupported(input)) {
        return Effect.succeedNone;
      }

      return Result.match(Schema.decodeUnknownResult(item)(input), {
        onFailure: (failure) => {
          const identifier = decodeIdentifier(options.identifier, input);
          return logDecodeRejection({
            operation: options.operation,
            location: index,
            ...(identifier === undefined ? {} : { identifier }),
            issue: failure.message,
          }).pipe(Effect.as(Option.some(Result.fail(input))));
        },
        onSuccess: (value) => Effect.succeedSome(Result.succeed(value)),
      });
    }
  ).pipe(Effect.map(EArray.getSomes));

/**
 * A response schema that rejects invalid array entries independently, at any
 * depth of a response. The complete item schema is applied once per entry, so
 * nested failures reject their parent entry instead of producing partially
 * decoded models.
 */
export const TolerantArray = <Item extends Schema.ConstraintDecoder<unknown>>(
  item: Item,
  options: ArrayResponseSchemaOptions
) =>
  Schema.Array(Schema.Unknown).pipe(
    Schema.decodeTo(Schema.Array(Schema.toType(item)), {
      decode: SchemaGetter.transformEffect((inputs) =>
        decodeEntries(item, options, inputs).pipe(
          Effect.map(EArray.getSuccesses)
        )
      ),
      encode: SchemaGetter.forbidden(
        () => "Cannot encode a tolerant array response"
      ),
    })
  );

/**
 * A `TolerantArray` that also says which entries it rejected, by the
 * identifier each still names; one without a readable identifier is only
 * logged.
 */
export const PartitionedArray = <
  Item extends Schema.ConstraintDecoder<unknown>,
  Identifier extends Schema.ConstraintDecoder<PropertyKey>,
>(
  item: Item,
  options: ArrayResponseSchemaOptions & { readonly identifier: Identifier }
) =>
  Schema.Array(Schema.Unknown).pipe(
    Schema.decodeTo(
      Schema.Struct({
        items: Schema.Array(Schema.toType(item)),
        rejected: Schema.Array(Schema.toType(options.identifier)),
      }),
      {
        decode: SchemaGetter.transformEffect((inputs) =>
          decodeEntries(item, options, inputs).pipe(
            Effect.map((entries) => {
              const [items, rejected] = EArray.separate(entries);
              return {
                items,
                rejected: EArray.getSuccesses(
                  rejected.map((input) =>
                    Schema.decodeUnknownResult(options.identifier)(input)
                  )
                ),
              };
            })
          )
        ),
        encode: SchemaGetter.forbidden(
          () => "Cannot encode a partitioned array response"
        ),
      }
    )
  );

/**
 * A response schema that rejects invalid key-value entries independently.
 * Both the key and the complete value must decode successfully.
 */
export const TolerantRecord = <
  Key extends Schema.Record.Key & Schema.ConstraintDecoder<PropertyKey>,
  Value extends Schema.ConstraintDecoder<unknown>,
>(
  key: Key,
  value: Value,
  options: CollectionResponseSchemaOptions
) => {
  const target = Schema.Record(Schema.toType(key), Schema.toType(value));

  return Schema.Record(Schema.String, Schema.Unknown).pipe(
    Schema.decodeTo(target, {
      decode: SchemaGetter.transformEffect((input) =>
        Effect.forEach(Object.entries(input), ([rawKey, rawValue]) => {
          const decodedKey = Schema.decodeResult(key)(rawKey);
          const decodedValue = Schema.decodeUnknownResult(value)(rawValue);

          if (Result.isSuccess(decodedKey) && Result.isSuccess(decodedValue)) {
            return Effect.succeedSome([
              decodedKey.success,
              decodedValue.success,
            ] as const);
          }

          const getIssue = () => {
            if (Result.isFailure(decodedKey)) {
              return `key: ${decodedKey.failure.message}`;
            }
            if (Result.isFailure(decodedValue)) {
              return `value: ${decodedValue.failure.message}`;
            }
            return "Unknown key-value decode failure";
          };
          const issue = getIssue();

          return logDecodeRejection({
            operation: options.operation,
            location: rawKey,
            identifier:
              decodeIdentifier(options.identifier, rawValue) ?? rawKey,
            issue,
          }).pipe(
            Effect.as(Option.none<readonly [Key["Type"], Value["Type"]]>())
          );
        }).pipe(Effect.map(EArray.getSomes), Effect.map(Object.fromEntries))
      ),
      encode: SchemaGetter.forbidden(
        () => "Cannot encode a tolerant record response"
      ),
    })
  );
};

/**
 * A nullable response field that becomes `null` when its value fails to
 * decode, for optional sub-models whose absence the widget already handles.
 */
export const TolerantNullOr = <Value extends Schema.ConstraintDecoder<unknown>>(
  value: Value,
  options: { readonly operation: string; readonly field: string }
) =>
  Schema.Unknown.pipe(
    Schema.decodeTo(Schema.NullOr(Schema.toType(value)), {
      decode: SchemaGetter.transformEffect((input) => {
        if (input === null) return Effect.succeed(null);

        return Result.match(Schema.decodeResult(value)(input), {
          onFailure: (failure) =>
            logDecodeFieldRejection({
              operation: options.operation,
              field: options.field,
              issue: failure.message,
            }).pipe(Effect.as(null)),
          onSuccess: Effect.succeed,
        });
      }),
      encode: SchemaGetter.forbidden(
        () => "Cannot encode a tolerant nullable response field"
      ),
    })
  );

/**
 * An enum field the API can extend: a value outside `known` decodes to
 * `"unknown"`, so new values never fail decoding while the widget compares
 * only against the values it knows.
 */
export const OpenLiterals = <Literals extends ReadonlyArray<string>>(
  known: Schema.Literals<Literals>
) => {
  const isKnown = Schema.is(known);

  return Schema.String.pipe(
    Schema.decodeTo(Schema.Union([known, Schema.Literal("unknown")]), {
      decode: SchemaGetter.transform((value) =>
        isKnown(value) ? value : ("unknown" as const)
      ),
      encode: SchemaGetter.forbidden(
        () => "Cannot encode an open enum response field"
      ),
    })
  );
};
