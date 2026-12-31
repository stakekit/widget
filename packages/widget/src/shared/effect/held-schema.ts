/**
 * Schemas for held values: values a component holds as they are, checked by a
 * guard and compared by reference, rather than validated field by field.
 *
 * Every Schema needs a JSON form: Effect UI's DevTools encode props, Models,
 * messages, shared values and query results through `Schema.toCodecJson`, and
 * a value without one is sent as a placeholder with a "failed to encode"
 * warning. `held` gives a held value the JSON form of the Schema describing
 * it; `opaque` gives a runtime handle, which has none, a readable label.
 */
import { Schema, SchemaGetter } from "effect";

/**
 * A runtime handle (a service, a translator, a wallet connector, a function,
 * a Host Configuration holding callbacks) checked by `is` and compared by
 * reference. Its JSON form is the label `<name>`, which never decodes back.
 */
export const opaque = <T>(name: string, is: (value: unknown) => value is T) => {
  const label = `<${name}>`;
  return Schema.declare(is, {
    expected: name,
    toCodecJson: () =>
      Schema.link<T>()(Schema.Literal(label), {
        decode: SchemaGetter.forbidden(
          () => `${label} is a runtime handle, which JSON can't carry`
        ),
        encode: SchemaGetter.transform(() => label),
      }),
  });
};

/**
 * A held value checked by `is` and compared by reference, whose JSON form is
 * `schema`'s, a Schema of its type or of a wider one: the DevTools show the
 * value, while the component checks and compares it no more than `is` does.
 */
export const held = <A, T extends A>(
  name: string,
  is: (value: unknown) => value is T,
  schema: Schema.Codec<A, unknown>
) =>
  Schema.declare(is, {
    expected: name,
    toCodecJson: () =>
      Schema.link<T>()(Schema.toCodecJson(schema), {
        // What decodes is checked by `is` as the declaration's value.
        decode: SchemaGetter.passthroughSupertype<T, A>(),
        encode: SchemaGetter.passthroughSubtype<A, T>(),
      }),
  });
