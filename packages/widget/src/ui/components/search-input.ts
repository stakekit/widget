import * as stylex from "@stylexjs/stylex";
import type { Renderer, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Input } from "effect/ui/kit";

import { Icon } from "../primitives/icon.ts";
import { sx } from "../sx.ts";
import { borderWidth, focusRing } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { controlHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { font, fontSize, lineHeight } from "../tokens/typography.stylex.ts";
import type { FieldSlot } from "./field.ts";
import { IconButton } from "./icon-button.ts";

/** The keys a search field hands to the listbox it controls. */
type ListboxKey = "ArrowDown" | "ArrowUp" | "Enter";

const listboxKeys: Partial<Record<string, ListboxKey>> = {
  ArrowDown: "ArrowDown",
  ArrowUp: "ArrowUp",
  Enter: "Enter",
};

/**
 * A search field, such as the token search of a select sheet. A clear button
 * shows once there is a query; a pointer's press on it leaves focus in the
 * field. Escape also clears it, and only reaches an enclosing dialog once the
 * field is empty. With `listbox` it is a combobox that moves through the
 * listbox's options. In a `Field`, pass its slot as `field`: the field's
 * label names it and its disabled state disables it.
 */
export const SearchInput = <M>(
  h: Html.H<M>,
  {
    value,
    onChange,
    label,
    placeholder = label,
    clearLabel,
    disabled: disabledOption = false,
    inputRef,
    autofocus = false,
    listbox,
    field,
    testId,
  }: Readonly<{
    value: string;
    /** What an edit sends, with the new query. */
    onChange: (value: string) => M;
    /** Names the input, unless a `Field` label does. */
    label?: string | undefined;
    /**
     * Says what the field searches, such as "Search tokens", so an empty
     * field never reads blank; unset, the `label`.
     */
    placeholder?: string | undefined;
    /** Names the button that clears the query. */
    clearLabel: string;
    /** Also disabled by an enclosing disabled `Field`. */
    disabled?: boolean;
    /** The input, such as for a dialog to focus when it opens. */
    inputRef?: Renderer.Ref<HTMLInputElement> | undefined;
    /**
     * Takes focus as the dialog it is in opens, ahead of the dialog's first
     * control.
     */
    autofocus?: boolean;
    /**
     * Makes the field a combobox over a listbox of results: focus stays in
     * the field while the arrow keys move through the options and Enter picks
     * one.
     */
    listbox?:
      | (Readonly<{
          /** The listbox's id. */
          id: string;
          /** Whether the listbox shows, such as not while there are no results. */
          expanded: boolean;
          /** The id of the option the keys have reached. */
          activeOptionId?: string | undefined;
        }> &
          (
            | Readonly<{
                /** What the arrow keys and Enter send. */
                onKey: (key: ListboxKey) => M;
                keys?: never;
              }>
            | Readonly<{
                /**
                 * The listbox owner's part that takes the field's keys, such
                 * as a `SelectSheet`'s: the arrow keys, Enter and Escape.
                 */
                keys: View.Part<"input", []>;
                onKey?: never;
              }>
          ))
      | undefined;
    /** The enclosing `Field`'s slot. */
    field?: FieldSlot | undefined;
    /** Renders as the input's `data-testid`. */
    testId?: string | undefined;
  }>
) => {
  const disabled = disabledOption || field?.disabled === true;
  const own = h.input
    .attrs({
      type: "search",
      "aria-label": label,
      "data-testid": testId,
      autofocus: autofocus ? "" : undefined,
      placeholder,
      autocomplete: "off",
      spellcheck: "false",
      ...(listbox === undefined
        ? {}
        : {
            role: "combobox",
            "aria-autocomplete": "list",
            "aria-controls": listbox.expanded ? listbox.id : undefined,
            "aria-expanded": `${listbox.expanded}`,
            "aria-activedescendant": listbox.expanded
              ? listbox.activeOptionId
              : undefined,
          }),
    })
    .pipe(sx(styles.input));
  const keyed =
    listbox?.keys === undefined
      ? own.on(
          "keydown",
          ({ key, composing }) => {
            // While an IME composes, its keys pick and commit characters.
            if (composing) return undefined;
            const listboxKey = listboxKeys[key];
            if (listbox !== undefined && listboxKey !== undefined) {
              return listbox.onKey(listboxKey);
            }
            return key === "Escape" && value !== "" ? onChange("") : undefined;
          },
          { preventDefault: true }
        )
      : listbox.keys(own);
  const referenced = inputRef === undefined ? keyed : keyed.ref(inputRef);
  return h.div.pipe(sx([styles.box, disabled && styles.disabled])).children(
    Icon(h, { name: "SearchIcon", size: "sm", tone: "muted" }),
    Input(h, {
      element: field === undefined ? referenced : field.control(referenced),
      props: { value, disabled },
      onUpdate: ({ value: next }) => onChange(next),
    }),
    value !== "" &&
      !disabled &&
      IconButton(h, {
        icon: "XIcon",
        label: clearLabel,
        size: "xs",
        onPress: onChange(""),
      }).on("mousedown", () => undefined, { preventDefault: "always" })
  );
};

const styles = stylex.create({
  // The ring marks the whole box while its input has focus. It keeps its
  // height in a capped column, such as a modal body over a scrolling list.
  box: {
    borderColor: color.borderStrong,
    borderRadius: radius.control,
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    gap: space[8],
    paddingInline: space[12],
    alignItems: "center",
    backgroundColor: color.surface,
    boxSizing: "border-box",
    display: "flex",
    flexShrink: 0,
    outlineColor: color.focusRing,
    outlineOffset: focusRing.offset,
    outlineStyle: {
      default: "none",
      ":has(input:focus-visible)": "solid",
    },
    outlineWidth: focusRing.width,
    transitionDuration: motion.fast,
    transitionProperty: "border-color",
    transitionTimingFunction: motion.easing,
    height: controlHeight.md,
  },
  disabled: { borderColor: color.border, cursor: "not-allowed" },
  input: {
    margin: 0,
    padding: 0,
    borderStyle: "none",
    appearance: "none",
    backgroundColor: "transparent",
    color: { default: color.text, ":disabled": color.textMuted },
    flexGrow: 1,
    fontFamily: font.sans,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    outlineStyle: "none",
    minWidth: 0,
    "::-webkit-search-cancel-button": { appearance: "none" },
    "::placeholder": { color: color.textMuted },
  },
});
