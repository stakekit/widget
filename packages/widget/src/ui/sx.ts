import * as stylex from "@stylexjs/stylex";

/**
 * What `sx` takes: styles from `stylex.create`, pseudo-elements included,
 * nested, or falsy to skip; what `stylex.props` takes.
 */
type Sx = stylex.StyleXArray<
  | stylex.CompiledStyles
  | Readonly<[stylex.CompiledStyles, stylex.InlineStyles]>
  | boolean
  | null
  | undefined
>;

/**
 * The part of an element builder `sx` writes: its `class` and `style`
 * attributes. Every builder has it, `h.el(tag)`'s included.
 */
interface Styleable {
  readonly elementAttrs: Readonly<Record<string, string>>;
  attr(name: string, value: string | undefined): this;
}

/** `existing` with `added` after it, `;`- or space-separated. */
const appended = (
  existing: string | undefined,
  added: string,
  separator: string
) =>
  existing === undefined || existing === ""
    ? added
    : `${existing}${separator}${added}`;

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
        : builder.attr(
            "class",
            appended(builder.elementAttrs["class"], compiled.className, " ")
          );
    if (compiled.style === undefined) return classed;
    const own = Object.entries(compiled.style).flatMap(([name, value]) =>
      value === undefined || value === null || value === ""
        ? []
        : [`${name}:${String(value)}`]
    );
    if (own.length === 0) return classed;
    return classed.attr(
      "style",
      appended(classed.elementAttrs["style"], own.join(";"), ";")
    );
  };
