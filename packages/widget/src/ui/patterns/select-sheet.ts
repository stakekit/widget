import * as stylex from "@stylexjs/stylex";
import { Schema } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { TokenAvatar } from "../components/avatar.ts";
import { Badge } from "../components/badge.ts";
import { Button } from "../components/button.ts";
import { ListRow, type ListRowOptions } from "../components/list-row.ts";
import { Modal } from "../components/modal.ts";
import { SearchInput } from "../components/search-input.ts";
import { Spinner } from "../components/spinner.ts";
import { VirtualList } from "../components/virtual-list.ts";
import { Stack } from "../primitives/stack.ts";
import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { listRowHeight } from "../tokens/size.stylex.ts";
import type { Tone } from "../tone.ts";
import { EmptyState, ErrorState } from "./state-message.ts";
import type { TokenLogo } from "./token.ts";

/** A badge beside an option's title. */
type SelectSheetBadge = Readonly<{
  label: string;
  tone?: Tone;
  /** Announces the badge as it appears, such as a pending state. */
  announce?: boolean;
  /** Says more about the badge, such as who issued a rating: read with the row. */
  hint?: string;
}>;

/** One choice of a select sheet, drawn as a `ListRow`. */
export type SelectSheetOption<M> = Readonly<{
  /** Unique within the sheet; `onSelect` receives it. */
  id: string;
  title: string;
  subtitle?: string | undefined;
  /** The trailing figure, such as a formatted balance. */
  value?: string | undefined;
  /** Under the value, such as its fiat equivalent. */
  subvalue?: string | undefined;
  /** `accent` marks the subvalue as an incentive, such as a campaign's rate. */
  subvalueTone?: "muted" | "accent";
  /** The leading logo, with its network badge. */
  logo?: TokenLogo | undefined;
  /** A leading element in place of `logo`, such as a network's icon. */
  leading?: View.Input<M>;
  badges?: ReadonlyArray<SelectSheetBadge> | undefined;
  /**
   * Label-value rows under the option, such as a validator's commission,
   * already formatted. Without a search field a detail with `copy` shows a
   * copy button after the row; a listbox's options hold no controls.
   */
  details?: ListRowOptions<M>["details"];
  disabled?: boolean;
  /** Renders as the option row's `data-testid`. */
  testId?: string | undefined;
}>;

/** A titled run of options, such as "Your tokens" and "All tokens". */
type SelectSheetGroup<M> = Readonly<{
  key: string;
  label: string;
  /** Heads the run with the avatar, its label in normal case. */
  logo?: TokenLogo | undefined;
  /** Ends over its options' values, such as "from 0.02%". */
  caption?: string | undefined;
  options: ReadonlyArray<SelectSheetOption<M>>;
}>;

/** A button under a select sheet's options. */
type SelectSheetAction<M> = Readonly<{
  label: string;
  onPress: NoInfer<M>;
  variant?: "primary" | "secondary";
  loading?: boolean;
  disabled?: boolean;
}>;

type OptionsOrGroups<M> =
  | Readonly<{ options: ReadonlyArray<SelectSheetOption<M>>; groups?: never }>
  | Readonly<{ groups: ReadonlyArray<SelectSheetGroup<M>>; options?: never }>;

type Selection =
  | Readonly<{
      /** The current choice's id, marked selected. */
      selectedId?: string | undefined;
      multiple?: never;
    }>
  | Readonly<{
      /** Takes several choices: each option shows a check. */
      multiple: Readonly<{ selectedIds: ReadonlyArray<string> }>;
      selectedId?: never;
    }>;

export type SelectSheetOptions<M> = OptionsOrGroups<M> &
  Selection &
  Readonly<{
    /** Tells two sheets under one parent apart. */
    key?: string;
    /** Names the sheet, such as "Select a token". */
    title: string;
    /**
     * `condensed` is for a compact choice, such as a network: 40px rows in
     * the narrower `picker` dialog.
     */
    density?: "comfortable" | "condensed";
    /** Shown over the search field, such as a warning. */
    notice?: View.Content<M>;
    /** Names the close button. */
    closeLabel: string;
    /** Whether the sheet shows; the caller keeps it. */
    open: boolean;
    /** Escape, a press outside, the close button or a swipe asks to close. */
    onClose: NoInfer<M>;
    /** Hidden, without closing, while another surface asks over it. */
    suspended?: boolean;
    /** Names the list of options, such as "Tokens". */
    listLabel: string;
    /**
     * Sent with the chosen option's id, by a press or by Enter in the search
     * field. The caller keeps the choice and closes the sheet, unless it
     * takes several choices or waits, such as for a wallet to switch.
     */
    onSelect: (id: string) => M;
    /**
     * The search field over the options. Filtering is the caller's: it
     * passes the options that match `value`. Each option marks the query's
     * terms in its title and subtitle. Closing the sheet clears the query.
     * With a search field the sheet holds its height, and with a fine
     * pointer the field takes focus as the sheet opens; with a touch the
     * sheet itself does, so no on-screen keyboard covers the options.
     */
    search?:
      | Readonly<{
          value: string;
          onChange: (value: string) => M;
          label: string;
          /** Says what the field searches; unset, `label`. */
          placeholder?: string | undefined;
          clearLabel: string;
          /** A control at the end of the field's row, such as a sort `Select`. */
          action?: View.Content<M>;
        }>
      | undefined;
    /**
     * Shown when there are no options, such as for a search with no match;
     * with a search field it is also announced.
     */
    empty?: Readonly<{ title: string; body?: string }> | undefined;
    /** Shown in place of the options when they failed to load. */
    error?:
      | Readonly<{
          title: string;
          body?: string;
          action?: Readonly<{
            label: string;
            onPress: NoInfer<M>;
            loading?: boolean;
          }>;
        }>
      | undefined;
    /** Buttons under the options; several stack in the order given. */
    footer?: ReadonlyArray<SelectSheetAction<M>> | undefined;
    /**
     * Shows a spinner, named by `loadingLabel`: in place of the options while
     * there are none, and over them while they are replaced.
     */
    loading?: boolean;
    loadingLabel?: string | undefined;
    /** Sent when the last option scrolls into view while `hasMore` is set. */
    onEndReached?: NoInfer<M> | undefined;
    hasMore?: boolean;
    loadingMore?: boolean;
    loadingMoreLabel?: string | undefined;
    /** Render as the `data-testid` of the sheet, its title and its search field. */
    testIds?:
      | Readonly<{ container?: string; title?: string; search?: string }>
      | undefined;
  }>;

const ListboxKey = Schema.Literals(["ArrowDown", "ArrowUp", "Enter"]);

const listboxKeys: Partial<Record<string, typeof ListboxKey.Type>> = {
  ArrowDown: "ArrowDown",
  ArrowUp: "ArrowUp",
  Enter: "Enter",
};

const SheetOption = Schema.Struct({
  id: Schema.String,
  disabled: Schema.Boolean,
});

const SheetProps = Schema.Struct({
  options: Schema.Array(SheetOption),
  selectedIds: Schema.Array(Schema.String),
  open: Schema.Boolean,
  query: Schema.String,
  /** Whether the options show, so Enter can choose one. */
  expanded: Schema.Boolean,
});

const SheetModel = Schema.Struct({
  /** Whether the keys or the query moved the active option off the choice. */
  moved: Schema.Boolean,
  /** The option the keys reached, by id, so it stays as the options reorder. */
  activeId: Schema.NullOr(Schema.String),
  coarsePointer: Schema.Boolean,
});

const SelectSheetMessage = UiSchema.TaggedEnum({
  PressedKey: { key: ListboxKey },
  PressedEscape: {},
  ChangedOpen: { open: Schema.Boolean },
  ChangedQuery: {},
  ChangedPointer: { coarse: Schema.Boolean },
});

const SelectSheetEvents = UiSchema.TaggedEnum({
  Chose: { id: Schema.String },
  ClearedQuery: {},
});

/**
 * The active option's index: the one the keys reached, or until they move,
 * the current choice; -1 for none, such as after a query.
 */
const activeIndex = (
  props: typeof SheetProps.Type,
  model: typeof SheetModel.Type
) =>
  model.moved
    ? props.options.findIndex((option) => option.id === model.activeId)
    : props.options.findIndex(
        (option) => props.selectedIds.includes(option.id) && !option.disabled
      );

/** The next option from `from` in `direction` that is not disabled. */
const nextEnabled = (
  options: ReadonlyArray<typeof SheetOption.Type>,
  from: number,
  direction: 1 | -1
) => {
  const next =
    direction === 1
      ? options.findIndex((option, index) => index > from && !option.disabled)
      : options.findLastIndex(
          (option, index) => index < from && !option.disabled
        );
  return next === -1 ? from : next;
};

/**
 * What a select sheet owns apart from its caller's state: the option its
 * keys reached and whether the pointer is a touch. Headless: `SelectSheet`
 * draws it.
 */
const SelectSheetKeys = Html.component({
  name: "SelectSheet",
  props: SheetProps,
  model: SheetModel,
  message: SelectSheetMessage,
  events: SelectSheetEvents,
}).make({
  init: () => ({ moved: false, activeId: null, coarsePointer: false }),
  onPropsChange: (props, previous) => {
    if (props.open !== previous.open) {
      return SelectSheetMessage.ChangedOpen({ open: props.open });
    }
    return props.query === previous.query
      ? undefined
      : SelectSheetMessage.ChangedQuery();
  },
  update: {
    PressedKey: ($, { key }) => {
      const { options, expanded } = $.props;
      const index = activeIndex($.props, $.model);
      if (key === "Enter") {
        const option = options[index];
        return expanded && option !== undefined && !option.disabled
          ? $.emit(SelectSheetEvents.Chose({ id: option.id }))
          : $.model;
      }
      const next = nextEnabled(options, index, key === "ArrowDown" ? 1 : -1);
      return $.evolve({ moved: true, activeId: options[next]?.id ?? null });
    },
    PressedEscape: ($) => $.emit(SelectSheetEvents.ClearedQuery()),
    // A sheet reopens on the current choice, and with every option listed
    // however it closed.
    ChangedOpen: ($, { open }) => {
      const reset = $.evolve({ moved: false, activeId: null });
      return !open && $.props.query !== ""
        ? reset.emit(SelectSheetEvents.ClearedQuery())
        : reset;
    },
    ChangedQuery: ($) => $.evolve({ moved: true, activeId: null }),
    ChangedPointer: ($, { coarse }) => $.evolve({ coarsePointer: coarse }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(pointer: coarse)", (coarse) =>
      SelectSheetMessage.ChangedPointer({ coarse })
    ),
  ],
  parts: (p, model) => ({
    active: activeIndex(p.props, model),
    /** The keys moved: the active option shows the focus ring. */
    moved: model.moved,
    coarsePointer: model.coarsePointer,
    /**
     * On the search field: the arrow keys and Enter move through and choose
     * the options; Escape clears a query, and only then reaches the sheet.
     */
    keys: p.part("input", (b) =>
      b.on(
        "keydown",
        ({ key, composing }) => {
          // While an IME composes, its keys pick and commit characters.
          if (composing) return undefined;
          const listboxKey = listboxKeys[key];
          if (listboxKey !== undefined) {
            return SelectSheetMessage.PressedKey({ key: listboxKey });
          }
          return key === "Escape" && p.props.query !== ""
            ? SelectSheetMessage.PressedEscape()
            : undefined;
        },
        { preventDefault: true }
      )
    ),
  }),
});

/** An option's badges; a hint is read with its row. */
const badgesOf = <M>(
  h: Html.H<M>,
  badges: ReadonlyArray<SelectSheetBadge> | undefined
) =>
  badges?.map((badge) =>
    h.span.children(
      Badge(h, {
        label: badge.label,
        tone: badge.tone ?? "neutral",
        ...(badge.announce === true ? { role: "status" as const } : {}),
      }),
      badge.hint !== undefined && VisuallyHidden(h).children(` ${badge.hint}`)
    )
  );

/**
 * The options as the keys move through them; the same options give the same
 * list, so a sheet over many options compares none again as its owner draws.
 */
const keyOptions = new WeakMap<
  ReadonlyArray<SelectSheetOption<unknown>>,
  ReadonlyArray<typeof SheetOption.Type>
>();
const keyOptionsOf = <M>(options: ReadonlyArray<SelectSheetOption<M>>) => {
  const found = keyOptions.get(options);
  if (found !== undefined) return found;
  const keyed = options.map((option) => ({
    id: option.id,
    disabled: option.disabled === true,
  }));
  keyOptions.set(options, keyed);
  return keyed;
};

/**
 * A sheet to choose one of many options, such as a token, a yield or a
 * validator: a `Modal` with a search field over a virtualized list of rows.
 * With a search field, focus stays in it while the arrow keys move through
 * the options and Enter chooses one; Escape clears the query, then closes.
 * It holds its height then, so the field stays put as the matches change,
 * and a search with no match shows its empty state where the options were.
 * It opens on the current choice, scrolled into view. Its rows are `flat`.
 * The caller keeps whether it is open, the query and the choice.
 */
export const SelectSheet = <M>(h: Html.H<M>, sheet: SelectSheetOptions<M>) => {
  const {
    key = "select-sheet",
    title,
    density = "comfortable",
    notice,
    closeLabel,
    open,
    onClose,
    suspended = false,
    listLabel,
    onSelect,
    search,
    empty,
    error,
    footer,
    loading = false,
    loadingLabel,
    onEndReached,
    hasMore = false,
    loadingMore = false,
    loadingMoreLabel,
    testIds,
  } = sheet;
  const flat =
    sheet.groups === undefined
      ? sheet.options
      : sheet.groups.flatMap((group) => group.options);
  const groupLabels =
    sheet.groups === undefined
      ? []
      : sheet.groups.flatMap((group) => group.options.map(() => group.label));
  const multiple = sheet.multiple !== undefined;
  const selectedIds =
    sheet.multiple?.selectedIds ??
    (sheet.selectedId === undefined ? [] : [sheet.selectedId]);
  const listId = h.id("select-sheet-list", key);
  const optionId = (option: SelectSheetOption<M>) =>
    h.id("select-sheet-option", `${key}:${option.id}`);
  const showsOptions = error === undefined && flat.length > 0;
  const showsEmpty = !loading && error === undefined && flat.length === 0;
  const replacing = loading && showsOptions;
  const condensed = density === "condensed";

  return SelectSheetKeys(h, {
    key,
    props: {
      options: keyOptionsOf(flat),
      selectedIds,
      open,
      query: search?.value ?? "",
      expanded: showsOptions,
    },
    onEmit: {
      Chose: ({ id }) => onSelect(id),
      ClearedQuery: () => search?.onChange(""),
    },
    view: (selectSheet) => {
      const active = flat[selectSheet.active];
      const rowOf = (option: SelectSheetOption<M>) => ({
        title: option.title,
        subtitle: option.subtitle,
        // Each row marks the query's terms in its title and subtitle.
        highlight: search?.value,
        value: option.value,
        subvalue: option.subvalue,
        subvalueTone: option.subvalueTone ?? "muted",
        details: option.details,
        testId: option.testId,
        density,
        variant: "flat" as const,
        leading:
          option.leading ??
          (option.logo === undefined
            ? undefined
            : TokenAvatar(h, {
                ...option.logo,
                key: `${key}:${option.id}`,
                decorative: true,
              })),
        badges: badgesOf(h, option.badges),
      });
      const listOptions = {
        key: `${key}:list`,
        label: listLabel,
        getKey: (option: SelectSheetOption<M>) => option.id,
        // A sheet that holds its height lets the list fill what the search
        // field leaves; otherwise the list caps itself and the sheet fits it.
        ...(search === undefined ? { maxHeight: "lg" as const } : {}),
        estimateSize: condensed
          ? Number.parseFloat(listRowHeight.condensed)
          : 64,
        activeIndex: selectSheet.active === -1 ? undefined : selectSheet.active,
        listId,
        hasMore,
        loadingMore,
        onEndReached,
        loadingMoreLabel,
      };
      const items =
        sheet.groups === undefined
          ? { items: sheet.options }
          : {
              stickyHeaders: true,
              groups: sheet.groups.map((group) => ({
                key: group.key,
                label: group.label,
                caption: group.caption,
                items: group.options,
                leading:
                  group.logo === undefined
                    ? undefined
                    : (place: string) =>
                        TokenAvatar(h, {
                          ...group.logo,
                          key: `${key}:group:${place}`,
                          size: "control",
                          decorative: true,
                        }),
              })),
            };
      const list =
        search === undefined
          ? VirtualList(h, {
              ...listOptions,
              ...items,
              renderItem: (option: SelectSheetOption<M>) =>
                ListRow(h, {
                  ...rowOf(option),
                  onPress: onSelect(option.id),
                  selected: selectedIds.includes(option.id),
                  check: multiple,
                  disabled: option.disabled === true,
                }),
            })
          : VirtualList(h, {
              ...listOptions,
              ...items,
              listRole: "listbox",
              multiselectable: multiple,
              renderOption: (option: SelectSheetOption<M>, index) =>
                ListRow(h, {
                  ...rowOf(option),
                  option: {
                    id: optionId(option),
                    selected: selectedIds.includes(option.id),
                    check: multiple,
                    // The focus ring follows the keys: on open the current
                    // choice reads by its selection ring alone, so the
                    // search field's is the only focus ring.
                    active: index === selectSheet.active && selectSheet.moved,
                    onSelect: onSelect(option.id),
                    disabled: option.disabled === true,
                    groupLabel: groupLabels[index],
                  },
                }),
            });

      const spinner =
        loading &&
        Stack(h, { align: "center" }).children(
          Spinner(h, loadingLabel === undefined ? {} : { label: loadingLabel })
        );
      // A state in place of the options sits where they would, centered in
      // the space a sheet that holds its height keeps for them.
      const inListArea = (state: View.Input<M>) =>
        h.div.pipe(sx(styles.state)).children(state);
      const body = () => {
        if (loading && flat.length === 0) return inListArea(spinner);
        if (error !== undefined) {
          return inListArea(
            ErrorState(h, {
              title: error.title,
              body: error.body,
              action: error.action,
            })
          );
        }
        if (flat.length === 0) {
          return empty === undefined
            ? null
            : inListArea(
                EmptyState(h, { title: empty.title, body: empty.body })
              );
        }
        return h.div.pipe(sx(styles.list)).children(list);
      };

      const searchField =
        search !== undefined &&
        // Beside an action the field takes the row's width; alone, in the
        // body's column, it keeps its height, so a short list starts right
        // under it.
        h.div.pipe(sx(search.action !== undefined && styles.field)).children(
          SearchInput(h, {
            value: search.value,
            onChange: search.onChange,
            label: search.label,
            placeholder: search.placeholder,
            clearLabel: search.clearLabel,
            testId: testIds?.search,
            // A touch keyboard would cover the options, so a coarse pointer
            // focuses the sheet rather than the field.
            autofocus: !selectSheet.coarsePointer,
            listbox: {
              id: listId,
              expanded: showsOptions,
              activeOptionId:
                active === undefined ? undefined : optionId(active),
              keys: selectSheet.keys,
            },
          })
        );

      return Modal(h, {
        key: `${key}:modal`,
        props: {
          open,
          suspended,
          title,
          closeLabel,
          size: condensed ? "picker" : "default",
          fixedHeight: search !== undefined,
          contentScrolls: true,
          ...(search !== undefined && selectSheet.coarsePointer
            ? { initialFocus: "dialog" as const }
            : {}),
          testId: testIds?.container,
          titleTestId: testIds?.title,
        },
        onEmit: {
          RequestedClose: () => onClose,
          PressedBack: () => undefined,
        },
        slots: {
          body: [
            notice,
            search?.action === undefined
              ? searchField
              : Stack(h, {
                  direction: "row",
                  align: "center",
                  gap: 8,
                }).children(searchField, search.action),
            // Focus stays in the field as the listbox goes, so a search with
            // no match is announced from a status mounted with the field.
            search !== undefined &&
              VisuallyHidden(h, { role: "status" }).children(
                showsEmpty && empty !== undefined
                  ? [empty.title, empty.body].filter(Boolean).join(". ")
                  : ""
              ),
            replacing && spinner,
            body(),
          ],
          footer: footer?.map((action) =>
            Button(h, {
              label: action.label,
              variant: action.variant ?? "secondary",
              onPress: action.onPress,
              loading: action.loading ?? false,
              disabled: action.disabled ?? false,
            })
          ),
        },
      });
    },
  });
};

const styles = stylex.create({
  field: { flexGrow: 1, minWidth: 0 },
  list: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
  },
  state: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    justifyContent: "center",
    minHeight: 0,
  },
});
