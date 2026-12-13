import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";

import type { FixedIconName } from "../icons/glyphs.ts";
import { Icon } from "../primitives/icon.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { borderWidth, focusRing, insetEdge } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { container } from "../tokens/container.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { presentationMarker } from "../tokens/presentation.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import {
  iconSize,
  listRowHeight,
  selectionControlSize,
  visuallyHiddenBox,
} from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { CopyButton } from "./copy-button.ts";
import { interactiveStyles } from "./interactive-styles.ts";
import { SearchHighlight } from "./search-highlight.ts";
import { Spinner } from "./spinner.ts";
import { toneTextStyles } from "./tone-styles.ts";
import { rowActionAnchor } from "./virtual-list.ts";

/**
 * `condensed` is a shorter row, for a compact choice such as a network, an
 * account or a wallet. Its avatar takes the `control` size, or `sm` in a 40px
 * row. A condensed row is `flat`.
 */
type ListRowDensity = "comfortable" | "condensed";

/**
 * One row look per context. `card` is for lists of what the user owns or
 * did, such as positions or activity: each row a filled surface. `flat` is
 * for pickers, every `SelectSheet` among them: no surface of its own, a tint
 * on hover. Either marks `selected` the same way: the selection ring inside
 * its edge over the accent tint.
 */
type ListRowVariant = "card" | "flat";

/** A state on a row's second line, such as "Action required". */
type ListRowStatus = Readonly<{
  text: string;
  tone: "neutral" | "success" | "warning" | "danger" | "info";
  /** A small leading icon, such as `WarningIcon`. */
  icon?: FixedIconName;
}>;

/** A line under a `ListRow`'s main line, such as why its switch is blocked. */
type ListRowNote = Readonly<{ text: string; tone: "warning" | "danger" }>;

/** One label-value row under a `ListRow`'s main line. */
type ListRowDetail = Readonly<{
  label: string;
  value: string;
  /** Copies `value` in full, whatever the detail shows. */
  copy?: Readonly<{
    value: string;
    /** Names the copy control, such as "Copy address". */
    label: string;
    /** Announced once copied, such as "Copied". */
    copiedLabel: string;
  }>;
}>;

type CommonOptions<M> = Readonly<{
  /** An avatar: `TokenAvatar`, `Avatar` or an icon. */
  leading?: View.Input<M>;
  title: string;
  subtitle?: string | undefined;
  /**
   * A search query, such as a picker's: each of its whitespace-separated
   * terms is marked where it shows in the title and subtitle, matched as
   * typed but for case. The strings read and name the row unchanged.
   */
  highlight?: string | undefined;
  /**
   * Badges beside the title; below the `sm` container size they move to the
   * second line, so the title keeps its room.
   */
  badges?: ReadonlyArray<View.Input<M>> | undefined;
  /**
   * A state after the subtitle on the second line, as colored text with an
   * optional icon rather than a chip, such as "⚠ Action required". The
   * subtitle keeps its room: the state's text truncates first, and below the
   * `sm` container size a state with an icon shows the icon alone, its text
   * still read.
   */
  status?: ListRowStatus | undefined;
  /** Unset, the row takes its `ListGroup`'s density, else `comfortable`. */
  density?: ListRowDensity;
  /** Unset, `card`. A condensed row is always `flat`. */
  variant?: ListRowVariant;
  /**
   * The trailing figure, such as a formatted balance. It never wraps: the
   * title truncates first.
   */
  value?: string | undefined;
  /**
   * The value did not happen, such as a failed transfer's amount: it reads
   * muted and struck through.
   */
  valueStruck?: boolean;
  /**
   * A figure before the value column, such as a reward rate. `success` is
   * for positive rates and claimable amounts only; `muted` is for a rate of
   * zero or none, such as "—". With `from` it shows only from that container
   * size up, so a narrow row keeps room for its title.
   */
  figure?:
    | Readonly<{
        text: string;
        tone?: "default" | "success" | "muted";
        from?: "sm";
      }>
    | undefined;
  /**
   * An element at the row's end, after the value column or in its place,
   * centered on the row, such as an "Install" `Badge`. It never shrinks: the
   * title truncates first.
   */
  trailing?: View.Input<M>;
  /** Context under the value, such as its fiat equivalent. */
  subvalue?: string | undefined;
  /** `accent` marks the subvalue as an incentive, such as a campaign's rate. */
  subvalueTone?: "muted" | "accent";
  /**
   * Label-value rows under the row's main line, such as a validator's
   * commission and staked balance. A detail with `copy` copies its value
   * without pressing the row: a copy button follows the row, outside its own
   * control. An option, as a listbox holds options only, keeps the button's
   * room after the value instead, marked with `rowActionAnchor` (the n-th
   * copy's anchor numbered n from 0), for its list to draw the button over
   * it (`VirtualList`'s `renderActions`).
   */
  details?: ReadonlyArray<ListRowDetail> | undefined;
  /**
   * A line under the row's main line and details, across the row, such as
   * why the row's switch cannot change: `danger` for what blocks it,
   * `warning` for a risk to weigh.
   */
  note?: ListRowNote | undefined;
  /** Renders as the row's `data-testid`. */
  testId?: string | undefined;
  /**
   * Work on the row is in progress, such as checking whether it is
   * available: it reads as busy and shows a spinner at its end.
   */
  busy?: boolean;
}>;

type ListRowLink<M> = Readonly<{
  href: string;
  /**
   * Sent on the press in place of following `href`, such as a router
   * navigating in place.
   */
  onPress?: NoInfer<M> | undefined;
  /** A pointer or keyboard focus reached the link. */
  onIntent?: NoInfer<M> | undefined;
  /** Opens the page in a new tab, such as another site's. */
  newTab?: boolean;
}>;

type ListRowOption<M> = Readonly<{
  /** The option's id, for the owner's `aria-activedescendant`. */
  id: string;
  selected: boolean;
  /** The option the owner's keys reached; it shows the focus ring. */
  active: boolean;
  onSelect: NoInfer<M>;
  disabled?: boolean;
  /**
   * Shows a check box for `selected` in place of the selection ring, as in a
   * listbox that takes several choices.
   */
  check?: boolean;
  /**
   * The title of the group the option is in, given as its description: a
   * virtualized listbox can't wrap its options in groups.
   */
  groupLabel?: string | undefined;
  /**
   * Where the option sits in the whole list, of which only the rows in view
   * render. Leave `count` unset while more options may load.
   */
  position?: Readonly<{ index: number; count?: number }>;
}>;

export type ListRowOptions<M> = CommonOptions<M> &
  (
    | Readonly<{
        /** Makes the row a button that sends this. */
        onPress: NoInfer<M>;
        selected?: boolean;
        /**
         * Shows a check box for `selected` in place of the selection ring, as
         * in a list that takes several choices.
         */
        check?: boolean;
        disabled?: boolean;
        option?: never;
        link?: never;
      }>
    | Readonly<{
        /**
         * Makes the row an option of a listbox whose owner, such as a
         * combobox, keeps focus and marks the option its keys reached.
         */
        option: ListRowOption<M>;
        onPress?: never;
        selected?: never;
        check?: never;
        disabled?: never;
        link?: never;
      }>
    | Readonly<{
        /** Makes the row a link. */
        link: ListRowLink<M>;
        selected?: never;
        onPress?: never;
        check?: never;
        disabled?: never;
        option?: never;
      }>
    | Readonly<{
        onPress?: never;
        selected?: never;
        check?: never;
        disabled?: never;
        option?: never;
        link?: never;
      }>
  );

const drawRow = <M>(
  h: Html.H<M>,
  options: ListRowOptions<M>,
  groupDensity: ListRowDensity | undefined
) => {
  const {
    leading,
    title,
    subtitle,
    highlight,
    badges,
    status,
    density,
    variant,
    value,
    valueStruck = false,
    figure,
    subvalue,
    subvalueTone = "muted",
    trailing,
    details,
    note,
    testId,
    busy = false,
    option,
    link,
  } = options;
  const condensed = (density ?? groupDensity) === "condensed";
  const flat = condensed || variant === "flat";
  const checked =
    option === undefined ? options.selected === true : option.selected;
  const showsCheckBox = option?.check ?? options.check ?? false;
  const ringsSelection = checked && !showsCheckBox;
  const checkBox =
    showsCheckBox &&
    h.span
      .attr("aria-hidden", "true")
      .pipe(sx([styles.check, checked && styles.checked]))
      .children(checked && Icon(h, { name: "CheckIcon", size: "sm" }));
  const valueText =
    value !== undefined &&
    Text(h, {
      weight: "medium",
      tone: valueStruck ? "muted" : "default",
      numeric: true,
    }).children(value);
  const values =
    (value !== undefined || subvalue !== undefined) &&
    Stack(h, { as: "span", gap: 2, align: "end" }).children(
      valueStruck
        ? h.span.pipe(sx(styles.struck)).children(valueText)
        : valueText,
      subvalue !== undefined &&
        Text(h, {
          variant: "caption",
          tone: subvalueTone,
          numeric: true,
        }).children(subvalue)
    );
  const trailingColumn =
    (figure !== undefined || values !== false || trailing !== undefined) &&
    h.span.pipe(sx(styles.trailing)).children(
      figure !== undefined &&
        h.span
          .pipe(
            sx([styles.figure, figure.from === "sm" && styles.figureFromSm])
          )
          .children(
            Text(h, {
              weight: "medium",
              tone: figure.tone ?? "default",
              numeric: true,
            }).children(figure.text)
          ),
      values,
      trailing
    );
  const secondLine =
    (subtitle !== undefined || status !== undefined) &&
    h.span.pipe(sx(styles.secondLine)).children(
      subtitle !== undefined &&
        Text(h, { variant: "caption", tone: "muted", truncate: true }).children(
          ...SearchHighlight(h, { text: subtitle, query: highlight })
        ),
      subtitle !== undefined &&
        status !== undefined &&
        h.span
          .attr("aria-hidden", "true")
          .pipe(sx(styles.separator))
          .children(
            Text(h, { variant: "caption", tone: "muted" }).children("·")
          ),
      status !== undefined &&
        h.span.pipe(sx([styles.status, toneTextStyles[status.tone]])).children(
          status.icon !== undefined &&
            Icon(h, { name: status.icon, size: "sm" }),
          h.span
            .pipe(
              sx([
                styles.statusText,
                status.icon !== undefined && styles.statusTextFromSm,
              ])
            )
            .children(
              Text(h, {
                variant: "caption",
                weight: "medium",
                truncate: true,
              }).children(status.text)
            )
        )
    );
  const main: ReadonlyArray<View.Input<M>> = [
    checkBox,
    leading !== undefined && h.span.pipe(sx(styles.leading)).children(leading),
    h.span
      .pipe(
        sx([
          styles.text,
          badges === undefined && secondLine === false && styles.textTitleOnly,
        ])
      )
      .children(
        h.span
          .pipe(sx(styles.title))
          .children(
            Text(h, { weight: "medium", truncate: true }).children(
              ...SearchHighlight(h, { text: title, query: highlight })
            )
          ),
        badges !== undefined &&
          h.span.pipe(sx(styles.badges)).children(...badges),
        secondLine
      ),
    trailingColumn,
    busy && Spinner(h, { size: "sm", tone: "muted" }),
  ];
  // A listbox holds options only, so an option's copy buttons draw over its
  // anchors from outside it; other rows' copy buttons follow them.
  const copies =
    option === undefined
      ? (details ?? []).flatMap((detail) =>
          detail.copy === undefined ? [] : [detail.copy]
        )
      : [];
  const hasDetails = details !== undefined && details.length > 0;
  const content: ReadonlyArray<View.Input<M>> =
    !hasDetails && note === undefined
      ? main
      : [
          Stack(h, { as: "span", gap: 8, grow: true }).children(
            h.span.pipe(sx(styles.main)).children(...main),
            hasDetails &&
              Stack(h, { as: "span", gap: 4 }).children(
                ...details.map((detail, detailIndex) =>
                  Stack(h, {
                    as: "span",
                    direction: "row",
                    justify: "between",
                    align: "center",
                    gap: 16,
                  }).children(
                    Text(h, { variant: "caption", tone: "muted" }).children(
                      detail.label
                    ),
                    option !== undefined && detail.copy !== undefined
                      ? h.span.pipe(sx(styles.copyable)).children(
                          Text(h, {
                            variant: "caption",
                            numeric: true,
                          }).children(detail.value),
                          // The copy button's room, which it draws over.
                          h.span
                            .attrs({
                              "aria-hidden": "true",
                              [rowActionAnchor]: String(
                                details
                                  .slice(0, detailIndex)
                                  .filter((before) => before.copy !== undefined)
                                  .length
                              ),
                            })
                            .pipe(sx(styles.copyAnchor))
                            .children(Icon(h, { name: "CopyIcon", size: "sm" }))
                        )
                      : Text(h, { variant: "caption", numeric: true }).children(
                          detail.value
                        )
                  )
                )
              ),
            note !== undefined &&
              Text(h, { variant: "caption", tone: note.tone }).children(
                note.text
              )
          ),
        ];
  const surface = [
    styles.root,
    flat && styles.flat,
    condensed && styles.condensed,
  ];
  const pressable = [
    surface,
    interactiveStyles.root,
    styles.interactive,
    flat && styles.flatInteractive,
    interactiveStyles.inset,
    ringsSelection && interactiveStyles.insetSelected,
    !flat && !ringsSelection && styles.interactiveEdge,
  ];
  const busyAttribute = busy ? "true" : undefined;

  const row = () => {
    if (option !== undefined) {
      const { groupLabel, position } = option;
      const disabled = option.disabled === true;
      const groupLabelId = h.id("group-label", option.id);
      const selectable = h.div
        // Focus stays on the owner; tabindex -1 keeps the option out of the
        // tab order, and pressing it doesn't pull focus from the owner.
        .attrs({
          role: "option",
          id: option.id,
          tabindex: "-1",
          "aria-selected": `${option.selected}`,
          "data-testid": testId,
          "aria-disabled": disabled ? "true" : undefined,
          "aria-busy": busyAttribute,
          "aria-describedby":
            groupLabel === undefined ? undefined : groupLabelId,
          "aria-posinset":
            position === undefined ? undefined : String(position.index + 1),
          "aria-setsize":
            position === undefined ? undefined : String(position.count ?? -1),
        })
        .on("mousedown", () => undefined, { preventDefault: "always" })
        .pipe(
          sx([
            pressable,
            option.active && styles.active,
            // The focus ring takes the selection ring's place on the choice
            // the keys reach, as focus does; the tint stays.
            option.active && ringsSelection && styles.selectedTint,
            disabled && styles.optionDisabled,
            disabled && flat && styles.flatDisabled,
          ])
        );
      const pressed = disabled
        ? selectable
        : selectable
            .on("click", option.onSelect)
            .on(
              "keydown",
              ({ key }) =>
                key === "Enter" || key === " " ? option.onSelect : undefined,
              { preventDefault: true }
            );
      return pressed.children(
        ...content,
        groupLabel !== undefined &&
          // A hidden element still describes the option that refers to it.
          h.span.attrs({ id: groupLabelId, hidden: "" }).children(groupLabel)
      );
    }
    if (link !== undefined) {
      const anchor = h.a
        .attrs({
          href: link.href,
          target: link.newTab === true ? "_blank" : undefined,
          rel: link.newTab === true ? "noopener noreferrer" : undefined,
          "data-testid": testId,
          "aria-busy": busyAttribute,
        })
        .pipe(sx([pressable, styles.link]));
      const interactive =
        link.onIntent === undefined
          ? anchor
          : anchor
              .on("pointerenter", link.onIntent)
              .on("focusin", link.onIntent);
      return (
        link.onPress === undefined
          ? interactive
          : interactive.on("click", link.onPress, { preventDefault: true })
      ).children(...content);
    }
    if (options.onPress === undefined) {
      return h.div
        .attrs({ "data-testid": testId, "aria-busy": busyAttribute })
        .pipe(sx(surface))
        .children(...content);
    }
    return KitButton(h, {
      props: { disabled: options.disabled === true },
      onPress: options.onPress,
    })
      .attrs({
        "data-testid": testId,
        "aria-busy": busyAttribute,
        "aria-pressed":
          options.selected === undefined ? undefined : `${options.selected}`,
      })
      .pipe(sx(pressable))
      .children(...content);
  };

  // A control may not nest in the row's own, so copy buttons follow it.
  return copies.length === 0
    ? row()
    : h.div.pipe(sx(styles.withCopies)).children(
        h.div.pipe(sx(styles.copiesRow)).children(row()),
        ...copies.map((detailCopy) =>
          CopyButton(h, {
            key: `copy:${title}:${detailCopy.label}`,
            props: { ...detailCopy, size: "sm" },
          })
        )
      );
};

/**
 * One row of a list: a leading avatar, a title with badges over a subtitle
 * and status, and a trailing value over its subvalue in tabular figures, and
 * optional detail rows and a note under them. The value never wraps; the
 * title truncates. With `onPress` the row is a button; `selected` reads as
 * pressed. With `link` it is a link. With `option` it is an option of a
 * listbox. With `check` a check box shows the selection, for a choice of
 * several. Rings draw inside the row's edge, so a scrolling list never
 * clips them.
 */
export function ListRow<M>(
  h: Html.H<M>,
  options: ListRowOptions<M> & Readonly<{ option: ListRowOption<M> }>
): ListRowOptionElement<M>;
export function ListRow<M>(
  h: Html.H<M>,
  options: ListRowOptions<M>
): ReturnType<typeof drawRow<M>>;
export function ListRow<M>(h: Html.H<M>, options: ListRowOptions<M>) {
  return drawRow(h, options, undefined);
}

/**
 * An option row's element: the `div` with the `option` role, which a
 * virtualized listbox takes as its row.
 */
export type ListRowOptionElement<M> = Html.Element<
  M,
  never,
  Html.EventsOf<"div">,
  HTMLDivElement,
  "div"
>;

/**
 * Rows read as one list, under an optional overline heading. `density` is
 * its rows'; condensed rows sit closer together, and, being flat, keep their
 * tint inside the content edge, so the heading steps in by their inline
 * padding to line up with their content.
 */
export const ListGroup = <M>(
  h: Html.H<M>,
  {
    label,
    density = "comfortable",
    rows,
  }: Readonly<{
    label?: string | undefined;
    density?: ListRowDensity;
    rows: ReadonlyArray<ListRowOptions<M>>;
  }>
) => {
  const labelId = h.id("list-group-label", label);
  const condensed = density === "condensed";
  return Stack(h, { gap: 8 }).children(
    label !== undefined &&
      h.div
        .pipe(sx(condensed && styles.flatHeading))
        .children(
          Text(h, { variant: "overline", tone: "muted" })
            .attr("id", labelId)
            .children(label)
        ),
    Stack(h, { as: "ul", gap: condensed ? 2 : 8 })
      .attr("aria-labelledby", label === undefined ? undefined : labelId)
      .children(...rows.map((row) => h.li.children(drawRow(h, row, density))))
  );
};

const styles = stylex.create({
  // In by a flat row's inline padding, so the heading lines up with its rows'
  // content, as a select sheet's group headers do.
  flatHeading: { paddingInline: space[12] },
  root: {
    margin: 0,
    borderColor: "transparent",
    borderRadius: radius.control,
    borderStyle: "none",
    gap: space[12],
    paddingBlock: space[12],
    paddingInline: space[12],
    alignItems: "center",
    // Under the `elevated` surface style a filled row lifts off the canvas as
    // a filled card does.
    backgroundColor: {
      default: color.surface,
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: color.surfaceRaised,
    },
    boxShadow: {
      default: null,
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: elevation.raised,
    },
    boxSizing: "border-box",
    color: color.text,
    display: "flex",
    // Under the `outlined` surface style a filled row edges in `border`, as a
    // filled card does: an outline just inside its edge, so its height holds.
    // A pressable row draws it in `interactiveEdge` instead, as its focus
    // ring takes the outline.
    outlineColor: color.border,
    outlineOffset: insetEdge.offset,
    outlineStyle: {
      default: null,
      [stylex.when.ancestor(
        '[data-sk-surface-style="outlined"]',
        presentationMarker
      )]: "solid",
    },
    outlineWidth: borderWidth.thin,
    minWidth: 0,
  },
  // The hover rule's `:not(:disabled)` outranks the ancestor condition, as on
  // a pressable card.
  interactive: {
    backgroundColor: {
      default: color.surface,
      ":hover:not(:disabled)": color.surfaceHover,
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: color.surfaceRaised,
    },
    display: "flex",
  },
  // A filled pressable row's `outlined` edge, drawn as an inset shadow: the
  // outline is its focus ring's, which an edge on the same outline would
  // outrank under the surface style's condition. Under `elevated` it keeps
  // the row's lift.
  interactiveEdge: {
    boxShadow: {
      default: null,
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: elevation.raised,
      [stylex.when.ancestor(
        '[data-sk-surface-style="outlined"]',
        presentationMarker
        // oxlint-disable-next-line design-system/no-raw-design-value -- composed only of the thin border width and the `border` role, drawn inset so it never meets the focus outline.
      )]: `inset 0 0 0 ${borderWidth.thin} ${color.border}`,
    },
  },
  main: {
    gap: space[12],
    alignItems: "center",
    display: "flex",
    minWidth: 0,
  },
  link: { textDecoration: "none" },
  flat: { backgroundColor: "transparent", boxShadow: "none" },
  condensed: {
    paddingBlock: space[8],
    minHeight: listRowHeight.condensed,
  },
  flatInteractive: {
    backgroundColor: {
      default: "transparent",
      ":hover:not(:disabled)": color.surfaceHover,
    },
  },
  flatDisabled: { backgroundColor: "transparent" },
  selectedTint: { backgroundColor: color.accentSoft },
  leading: { display: "flex", flexShrink: 0 },
  // The title and badges over the second line. Below `sm` the badges trail
  // the second line, so the title has the whole first line; from `sm` they
  // follow the title, which truncates before they move.
  text: {
    gridTemplateAreas: {
      default: '"title title" "second badges"',
      [container.sm]: '"title badges" "second second"',
    },
    alignItems: "center",
    columnGap: space[8],
    display: "grid",
    flexGrow: 1,
    gridTemplateColumns: {
      default: "minmax(0, 1fr) auto",
      [container.sm]: "minmax(0, max-content) minmax(max-content, 1fr)",
    },
    rowGap: space[2],
    minWidth: 0,
  },
  textTitleOnly: {
    gridTemplateAreas: '"title"',
    gridTemplateColumns: "minmax(0, 1fr)",
  },
  // Each part takes its named area of `text`.
  title: {
    gridColumnEnd: "title",
    gridColumnStart: "title",
    gridRowEnd: "title",
    gridRowStart: "title",
    minWidth: 0,
  },
  badges: {
    gap: space[4],
    alignItems: "center",
    display: "flex",
    gridColumnEnd: "badges",
    gridColumnStart: "badges",
    gridRowEnd: "badges",
    gridRowStart: "badges",
    justifySelf: { default: "end", [container.sm]: "start" },
    whiteSpace: "nowrap",
  },
  // Sized as if empty across, the second line asks the grid for no width of
  // its own: it spans what the title and badges leave, and a long status
  // truncates there rather than widening its columns over the title.
  secondLine: {
    gap: space[4],
    alignItems: "center",
    contain: "inline-size",
    display: "flex",
    gridColumnEnd: "second",
    gridColumnStart: "second",
    gridRowEnd: "second",
    gridRowStart: "second",
    minWidth: 0,
  },
  separator: { display: "flex", flexShrink: 0 },
  // The state gives way before the subtitle: it starts from no width and
  // takes only the room the subtitle leaves, so its text truncates first,
  // down to its icon, and the subtitle keeps its text whole until the line
  // cannot hold it.
  status: {
    gap: space[2],
    alignItems: "center",
    display: "inline-flex",
    flexBasis: 0,
    flexGrow: 1,
    flexShrink: 1,
    whiteSpace: "nowrap",
    minWidth: iconSize.sm,
  },
  statusText: { display: "flex", minWidth: 0 },
  // Below `sm` a state with an icon shows the icon alone; its text stays for
  // assistive technology, as `VisuallyHidden` keeps it.
  statusTextFromSm: {
    margin: { default: visuallyHiddenBox.margin, [container.sm]: 0 },
    overflow: "hidden",
    clipPath: { default: "inset(50%)", [container.sm]: "none" },
    position: { default: "absolute", [container.sm]: "static" },
    height: { default: visuallyHiddenBox.size, [container.sm]: "auto" },
    width: { default: visuallyHiddenBox.size, [container.sm]: "auto" },
  },
  // Values and figures never wrap or shrink: the title truncates first.
  trailing: {
    gap: space[16],
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  figure: { display: "flex", flexShrink: 0 },
  figureFromSm: { display: { default: "none", [container.sm]: "flex" } },
  struck: { textDecorationLine: "line-through" },
  check: {
    borderColor: color.textMuted,
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: borderWidth.thick,
    alignItems: "center",
    boxSizing: "border-box",
    color: color.onAccent,
    display: "flex",
    flexShrink: 0,
    justifyContent: "center",
    height: selectionControlSize.checkbox,
    width: selectionControlSize.checkbox,
  },
  checked: { borderColor: color.accent, backgroundColor: color.accent },
  withCopies: {
    gap: space[4],
    alignItems: "center",
    display: "flex",
    minWidth: 0,
  },
  copiesRow: { flexGrow: 1, minWidth: 0 },
  copyable: {
    gap: space[4],
    alignItems: "center",
    display: "inline-flex",
    minWidth: 0,
  },
  // As an `xs` copy button: its icon in its padding. Its list draws the
  // button over it.
  copyAnchor: {
    padding: space[4],
    display: "inline-flex",
    flexShrink: 0,
    visibility: "hidden",
  },
  // The focus ring marks the option the owner's keys reached, as focus would.
  active: {
    backgroundColor: color.surfaceHover,
    outlineColor: color.focusRing,
    outlineOffset: focusRing.insetOffset,
    outlineStyle: focusRing.insetStyle,
    outlineWidth: focusRing.insetWidth,
  },
  optionDisabled: {
    backgroundColor: color.surface,
    color: color.textMuted,
    cursor: "not-allowed",
    // A div never matches `:disabled`, so the press scale is undone here.
    transform: "none",
  },
});
