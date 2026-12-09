import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Field as KitField } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";

type FieldParts = Parameters<Parameters<typeof KitField>[1]["view"]>[0];

/**
 * What a `Field` hands its input: `control` to draw the input's element on,
 * which names it by the label and describes it by the description, warning
 * or error, and the field's state, for the input's parts the control does
 * not reach, such as a clear button.
 */
export type FieldSlot = Readonly<{
  control: FieldParts["control"];
  disabled: boolean;
  invalid: boolean;
}>;

/**
 * A labelled input on kit `Field`: the label above it names it, the
 * description, warning or error under it describes it, and an error marks it
 * invalid. `input` draws the one input, such as a `SearchInput`, on the
 * slot's `control`.
 */
export const Field = <M>(
  h: Html.H<M>,
  {
    key = "field",
    label,
    description,
    descriptionAtEnd = false,
    error,
    warning,
    disabled = false,
    input,
  }: Readonly<{
    /** Tells sibling fields apart under one parent. */
    key?: string;
    /**
     * The label; it names the control. Without one, the control names
     * itself, such as where a visible title outside the field already reads
     * as its name.
     */
    label?: string | undefined;
    /**
     * Help under the control; it describes the control. It may hold an
     * inline control, such as an amount's minimum that fills itself in.
     */
    description?: View.Input<M>;
    /**
     * Sets the description at the end of the line under the control, kept
     * beside any error or warning instead of giving way to it, such as an
     * amount's limits, which stay in view as the helper while an error shows.
     */
    descriptionAtEnd?: boolean;
    /** Shown under the control and marks it invalid. */
    error?: string | undefined;
    /**
     * Shown in the error's place in the warning tone while there is no error,
     * such as a balance too small for any amount before one is typed. It
     * describes the control without marking it invalid.
     */
    warning?: string | undefined;
    disabled?: boolean;
    /** The one input, drawn on the slot's `control`. */
    input: (slot: FieldSlot) => View.Input<M>;
  }>
) => {
  const invalid = error !== undefined;
  const warns = !invalid && warning !== undefined;
  const shown = descriptionAtEnd || (!invalid && !warns);
  const described = description !== undefined && shown;
  return KitField(h, {
    key,
    props: { invalid, disabled, described },
    view: (field) => {
      const warningId = h.id("field-warning", key);
      const descriptionPart =
        described &&
        field
          .description(h.p)
          .pipe(sx([styles.help, descriptionAtEnd && styles.end]))
          .children(description);
      const messagePart = invalid
        ? field
            .error(h.p)
            ?.pipe(sx([styles.help, styles.error]))
            .children(error)
        : warns &&
          h.p
            .attr("id", warningId)
            .pipe(sx([styles.help, styles.warning]))
            .children(warning);
      // A warning describes the control as well, beside the description.
      const control: FieldSlot["control"] = warns
        ? (element) =>
            field.control(element.attr("aria-describedby", warningId))
        : field.control;
      const help = descriptionAtEnd
        ? (messagePart !== false || descriptionPart !== false) &&
          h.div.pipe(sx(styles.helpRow)).children(messagePart, descriptionPart)
        : messagePart || descriptionPart;
      return field
        .root(h.div)
        .pipe(sx(styles.root))
        .children(
          label !== undefined &&
            field.label(h.label).pipe(sx(styles.label)).children(label),
          input({ control, disabled: field.disabled, invalid }),
          help
        );
    },
  });
};

const styles = stylex.create({
  root: {
    gap: space[6],
    display: "flex",
    flexDirection: "column",
    fontFamily: font.sans,
    minWidth: 0,
  },
  label: {
    color: { default: color.text, ":is([data-disabled])": color.textMuted },
    fontSize: fontSize.label,
    fontWeight: fontWeight.medium,
    lineHeight: lineHeight.label,
  },
  help: {
    margin: 0,
    color: color.textMuted,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
  },
  error: { color: color.danger },
  warning: { color: color.warning },
  helpRow: {
    gap: space[8],
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  end: { marginInlineStart: "auto", textAlign: "end" },
});
