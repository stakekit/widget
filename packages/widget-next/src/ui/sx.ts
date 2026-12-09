import * as stylex from "@stylexjs/stylex";

/** What `sx` takes: styles from `stylex.create`, nested, or falsy to skip. */
type Sx = stylex.StyleXStyles;

/** The part of an element builder `sx` writes: its classes and inline style. */
interface Styleable {
  readonly elementAttrs: Readonly<Record<string, string>>;
  class(...tokens: ReadonlyArray<string | false | null | undefined>): this;
  attr(name: string, value: string | undefined): this;
}

/**
 * The bridge from StyleX to Effect UI's element builders (from the
 * `poc/effect-ui` Earn island): `h.div.pipe(sx([styles.base, busy &&
 * styles.busy]))` appends the compiled classes to the builder's class list and
 * merges a dynamic style's custom properties into its inline style, keeping
 * what a kit part set there.
 */
export const sx =
  (styles: Sx) =>
  <B extends Styleable>(builder: B): B => {
    const compiled = stylex.props(styles);
    const classed =
      compiled.className === undefined || compiled.className === ""
        ? builder
        : builder.class(compiled.className);
    if (compiled.style === undefined) return classed;
    const own = Object.entries(compiled.style).flatMap(([name, value]) =>
      value === undefined || value === null || value === ""
        ? []
        : [`${name}:${String(value)}`]
    );
    if (own.length === 0) return classed;
    const existing = classed.elementAttrs["style"];
    return classed.attr(
      "style",
      existing === undefined || existing === ""
        ? own.join(";")
        : `${existing};${own.join(";")}`
    );
  };
