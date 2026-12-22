import * as stylex from "@stylexjs/stylex";
import { Effect, Queue, Schema, Stream } from "effect";
import { memoize } from "effect/Function";
import { Mount, UiSchema, type View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { TokenAvatar } from "../components/avatar.ts";
import { Badge } from "../components/badge.ts";
import { Button } from "../components/button.ts";
import { CopyButton } from "../components/copy-button.ts";
import { BusyPresentation } from "../components/delayed-busy.ts";
import { ListRow, type ListRowOptions } from "../components/list-row.ts";
import { Modal } from "../components/modal.ts";
import { SearchInput } from "../components/search-input.ts";
import { Skeleton } from "../components/skeleton.ts";
import { Spinner } from "../components/spinner.ts";
import { Tooltip, TooltipGroup } from "../components/tooltip.ts";
import { VirtualList } from "../components/virtual-list.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { listRowHeight } from "../tokens/size.stylex.ts";
import type { Tone } from "../tone.ts";
import { loadingStyles } from "./loading-region.ts";
import { EmptyState, ErrorState } from "./state-message.ts";
import type { TokenLogo } from "./token.ts";

/** A badge beside an option's title. */
type SelectSheetBadge = Readonly<{
  label: string;
  tone?: Tone;
  /** Announces the badge as it appears, such as a pending state. */
  announce?: boolean;
  /**
   * Says more about the badge, such as who issued a rating: read with the
   * row, and shown as a tooltip over the badge while the pointer rests on it
   * or the keys reach its option.
   */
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
   * already formatted. A detail with `copy` shows a copy button beside its
   * value that copies without choosing the option. In a listbox, which
   * holds options only, the button draws over the option from outside it,
   * and the keys' active option's buttons are the list's one tab stop.
   */
  details?: ListRowOptions<M>["details"];
  /**
   * A state at the option's end, such as a wallet confirming the choice or
   * failing to: the title truncates first, so the row keeps its height.
   * `busy` reads the option as busy and turns a spinner after the label,
   * which is announced as it appears.
   */
  endStatus?:
    | Readonly<{
        label?: string | undefined;
        tone?: "muted" | "danger";
        busy?: boolean;
      }>
    | undefined;
  disabled?: boolean;
  /** Renders as the option row's `data-testid`. */
  testId?: string | undefined;
}>;

/** A titled run of options, such as "Your tokens" and "All tokens". */
type SelectSheetGroup<M> = Readonly<{
  key: string;
  label: string;
  testId?: string | undefined;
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
  onIntent?: NoInfer<M> | undefined;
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
    /** Pairs this sheet with its trigger's `pickerKey` under the same parent. */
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
          /**
           * Names the options' order when `action` sets it: a new one shows
           * from the top, as a new query does.
           */
          order?: string;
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
     * After a delay, shows placeholder rows before the first options, or a
     * spinner in the title while existing options refresh.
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
  /** Takes several choices, none of which is the current one. */
  multiple: Schema.Boolean,
  open: Schema.Boolean,
  query: Schema.String,
  /** Names the options' order. */
  order: Schema.String,
  /** Whether the options show, so Enter can choose one. */
  expanded: Schema.Boolean,
});

const SheetModel = Schema.Struct({
  /** Whether the keys, the query or the order moved the keys' place off the choice. */
  moved: Schema.Boolean,
  /** The option the keys reached, by id, so it stays as the options reorder. */
  activeId: Schema.NullOr(Schema.String),
  /** The option at the keys' place was in view and the list scrolled it out. */
  scrolledAway: Schema.Boolean,
  coarsePointer: Schema.Boolean,
});

const SelectSheetMessage = UiSchema.TaggedEnum({
  PressedKey: { key: ListboxKey },
  PressedEscape: {},
  ChangedOpen: { open: Schema.Boolean },
  ChangedResults: {},
  ScrolledOption: { away: Schema.Boolean },
  ChangedPointer: { coarse: Schema.Boolean },
});

const SelectSheetEvents = UiSchema.TaggedEnum({
  Chose: { id: Schema.String },
  ClearedQuery: {},
});

/**
 * Where the keys move from: the option they reached, or until they move, the
 * first choice; -1 for none, such as after a query.
 */
const keysIndex = (
  props: typeof SheetProps.Type,
  model: typeof SheetModel.Type
) =>
  model.moved
    ? props.options.findIndex((option) => option.id === model.activeId)
    : props.options.findIndex(
        (option) => props.selectedIds.includes(option.id) && !option.disabled
      );

/**
 * The option Enter chooses, which the user sees marked: the one the keys
 * reached, or until they move, the current choice. -1 for none, such as
 * while it is scrolled out of view, or among several choices, where Enter
 * would drop one.
 */
const activeIndex = (
  props: typeof SheetProps.Type,
  model: typeof SheetModel.Type
) =>
  model.scrolledAway || (props.multiple && !model.moved)
    ? -1
    : keysIndex(props, model);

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
 * Reports whether the list scrolled the option with `id` out of view, once it
 * has been in view: until then the list may still be scrolling to it. An
 * option is in view while its middle is.
 */
const TrackOption = Mount.makeStream(
  "TrackOption",
  { args: { id: Schema.NullOr(Schema.String) } },
  (list: HTMLElement, _args, changes) =>
    changes.pipe(
      Stream.switchMap(({ id }) =>
        id === null
          ? Stream.empty
          : Stream.callback<boolean>((queue) =>
              Effect.acquireRelease(
                Effect.sync(() => {
                  const selector = `[data-key="${CSS.escape(id)}"]`;
                  let away: boolean | undefined;
                  const check = () => {
                    const bounds = list.getBoundingClientRect();
                    const option = list
                      .querySelector(selector)
                      ?.getBoundingClientRect();
                    const middle =
                      option === undefined
                        ? Number.NaN
                        : option.top + option.height / 2;
                    const next = !(
                      middle >= bounds.top && middle <= bounds.bottom
                    );
                    if (next === away || (next && away === undefined)) return;
                    away = next;
                    Queue.offerUnsafe(queue, next);
                  };
                  // The region that scrolls is inside; its scroll doesn't bubble.
                  list.addEventListener("scroll", check, {
                    capture: true,
                    passive: true,
                  });
                  // After a jump the rows there render once it has scrolled.
                  const rows = new MutationObserver(check);
                  rows.observe(list, { childList: true, subtree: true });
                  check();
                  return { check, rows };
                }),
                ({ check, rows }) =>
                  Effect.sync(() => {
                    list.removeEventListener("scroll", check, {
                      capture: true,
                    });
                    rows.disconnect();
                  })
              )
            )
      )
    )
);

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
  init: () => ({
    moved: false,
    activeId: null,
    scrolledAway: false,
    coarsePointer: false,
  }),
  onPropsChange: (props, previous) => {
    if (props.open !== previous.open) {
      return SelectSheetMessage.ChangedOpen({ open: props.open });
    }
    return props.query === previous.query && props.order === previous.order
      ? undefined
      : SelectSheetMessage.ChangedResults();
  },
  update: {
    PressedKey: ($, { key }) => {
      const { options, expanded } = $.props;
      if (key === "Enter") {
        const option = options[activeIndex($.props, $.model)];
        return expanded && option !== undefined && !option.disabled
          ? $.emit(SelectSheetEvents.Chose({ id: option.id }))
          : $.model;
      }
      const index = keysIndex($.props, $.model);
      const next = nextEnabled(options, index, key === "ArrowDown" ? 1 : -1);
      return $.evolve({
        moved: true,
        activeId: options[next]?.id ?? null,
        // The list scrolls to another option, and leaves the same one be.
        scrolledAway: next === index && $.model.scrolledAway,
      });
    },
    PressedEscape: ($) => $.emit(SelectSheetEvents.ClearedQuery()),
    // A sheet reopens on the current choice, and with every option listed
    // however it closed.
    ChangedOpen: ($, { open }) => {
      const reset = $.evolve({
        moved: false,
        activeId: null,
        scrolledAway: false,
      });
      return !open && $.props.query !== ""
        ? reset.emit(SelectSheetEvents.ClearedQuery())
        : reset;
    },
    ChangedResults: ($) =>
      $.evolve({ moved: true, activeId: null, scrolledAway: false }),
    ScrolledOption: ($, { away }) => $.evolve({ scrolledAway: away }),
    ChangedPointer: ($, { coarse }) => $.evolve({ coarsePointer: coarse }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(pointer: coarse)", (coarse) =>
      SelectSheetMessage.ChangedPointer({ coarse })
    ),
  ],
  parts: (p, model) => ({
    active: activeIndex(p.props, model),
    /** Where the keys move from, in view or not. */
    place: keysIndex(p.props, model),
    /** The keys moved: the option at their place shows the focus ring. */
    moved: model.moved,
    coarsePointer: model.coarsePointer,
    /** Around the listbox, to tell when the option at the keys' place leaves view. */
    listbox: p.part("div", (b) =>
      b.onMount(
        TrackOption({
          id: p.props.options[keysIndex(p.props, model)]?.id ?? null,
        }).pipe(
          Mount.map((away) => SelectSheetMessage.ScrolledOption({ away }))
        )
      )
    ),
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

const BadgeHintMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedShown: {},
});

/**
 * A badge with a hint shown over it while the pointer rests on it (as a
 * group's tooltip) or while `shown`, such as while the keys reach its
 * option. Escape or a press elsewhere hides a shown hint until `shown`
 * changes. The hint is read with the row, so the tooltip is not.
 */
const BadgeHint = Html.component({
  name: "BadgeHint",
  props: Schema.Struct({
    label: Schema.String,
    tone: Schema.Literals([
      "neutral",
      "accent",
      "success",
      "warning",
      "danger",
      "info",
    ]),
    hint: Schema.String,
    shown: Schema.Boolean,
  }),
  model: Schema.Struct({
    /** The pointer opened it. */
    hovered: Schema.Boolean,
    /** Closed while `shown`, until `shown` changes. */
    dismissed: Schema.Boolean,
  }),
  message: BadgeHintMessage,
}).make({
  init: () => ({ hovered: false, dismissed: false }),
  onPropsChange: (props, previous) =>
    props.shown === previous.shown
      ? undefined
      : BadgeHintMessage.ChangedShown(),
  update: {
    ChangedOpen: ($, { open }) =>
      open
        ? $.evolve({ hovered: true, dismissed: false })
        : $.evolve({ hovered: false, dismissed: $.props.shown }),
    ChangedShown: ($) => $.evolve({ dismissed: false }),
  },
  view: (h, { hovered, dismissed }) =>
    Tooltip(h, {
      label: h.props.hint,
      open: !dismissed && (hovered || h.props.shown),
      onOpenChange: (open) => BadgeHintMessage.ChangedOpen({ open }),
      grouped: true,
      decorative: true,
      // Inside an option, which may hold no control: an anchor without
      // `href` is neither a link nor a tab stop.
      trigger: h.a
        .pipe(sx(styles.hintTrigger))
        .children(Badge(h, { label: h.props.label, tone: h.props.tone })),
    }),
});

/**
 * An option's badges; a hint is read with its row and shows over its badge
 * on hover, or while `hintShown`.
 */
const badgesOf = <M>(
  h: Html.H<M>,
  optionKey: string,
  badges: ReadonlyArray<SelectSheetBadge> | undefined,
  hintShown: boolean
) =>
  badges?.map((badge) =>
    h.span.children(
      badge.hint === undefined
        ? Badge(h, {
            label: badge.label,
            tone: badge.tone ?? "neutral",
            ...(badge.announce === true ? { role: "status" as const } : {}),
          })
        : BadgeHint(h, {
            key: `${optionKey}:hint:${badge.label}`,
            props: {
              label: badge.label,
              tone: badge.tone ?? "neutral",
              hint: badge.hint,
              shown: hintShown,
            },
          }),
      badge.hint !== undefined && VisuallyHidden(h).children(` ${badge.hint}`)
    )
  );

/**
 * The options as the keys move through them; the same options give the same
 * list, so a sheet over many options compares none again as its owner draws.
 */
const keyOptionsOf = memoize(
  (options: ReadonlyArray<SelectSheetOption<unknown>>) =>
    options.map((option) => ({
      id: option.id,
      disabled: option.disabled === true,
    }))
);

/**
 * A sheet to choose one of many options, such as a token, a yield or a
 * validator: a `Modal` with a search field over a virtualized list of rows.
 * With a search field, focus stays in it while the arrow keys move through
 * the options and Enter chooses the active one while it is in view; Escape
 * clears the query, then closes.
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
  const waiting = open && error === undefined && loading;
  const query = search?.value ?? "";
  const condensed = density === "condensed";
  const copyable = flat.some((option) =>
    option.details?.some((detail) => detail.copy !== undefined)
  );

  // Hold only the list, never the dialog or search field. Enter must not
  // select an option before the listbox is actually on screen.
  const renderSheet = ({
    shown,
    revealed,
  }: {
    shown: boolean;
    revealed: boolean;
  }) => {
    const pending =
      error === undefined && (shown || (loading && flat.length === 0));
    const showsOptions = !pending && error === undefined && flat.length > 0;
    const showsEmpty = !pending && error === undefined && flat.length === 0;
    return SelectSheetKeys(h, {
      key,
      props: {
        options: pending ? [] : keyOptionsOf(flat),
        selectedIds,
        multiple,
        open,
        query,
        order: search?.order ?? "",
        expanded: showsOptions,
      },
      onEmit: {
        Chose: ({ id }) => onSelect(id),
        ClearedQuery: () => search?.onChange(""),
      },
      view: (selectSheet) => {
        const active = flat[selectSheet.active];
        const rowOf = (option: SelectSheetOption<M>, hintShown: boolean) => ({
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
          badges: badgesOf(h, `${key}:${option.id}`, option.badges, hintShown),
          trailing:
            option.endStatus?.label === undefined
              ? undefined
              : Text(h, {
                  variant: "caption",
                  weight: "medium",
                  tone: option.endStatus.tone ?? "muted",
                })
                  .attr("role", "status")
                  .children(option.endStatus.label),
          busy: option.endStatus?.busy === true,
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
          // It opens on the current choice, then follows the keys alone, so
          // a pointer changing the choices leaves the list where it is.
          initialIndex:
            selectSheet.place === -1 ? undefined : selectSheet.place,
          activeIndex:
            selectSheet.moved && selectSheet.place !== -1
              ? selectSheet.place
              : undefined,
          resultsKey: `${search?.order ?? ""}:${query}`,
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
                  testId: group.testId,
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
                    ...rowOf(option, false),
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
                renderOption: (option: SelectSheetOption<M>, index) => {
                  // The focus ring follows the keys: on open the current
                  // choice reads by its selection ring alone, so the search
                  // field's is the only focus ring.
                  const reached =
                    index === selectSheet.place && selectSheet.moved;
                  return ListRow(h, {
                    ...rowOf(option, reached),
                    option: {
                      id: optionId(option),
                      selected: selectedIds.includes(option.id),
                      check: multiple,
                      active: reached,
                      onSelect: onSelect(option.id),
                      disabled: option.disabled === true,
                      groupLabel: groupLabels[index],
                    },
                  });
                },
                renderActions: copyable
                  ? (option: SelectSheetOption<M>, index) =>
                      (option.details ?? []).flatMap((detail) =>
                        detail.copy === undefined
                          ? []
                          : [
                              CopyButton(h, {
                                key: `${key}:${option.id}:copy:${detail.label}`,
                                props: {
                                  ...detail.copy,
                                  // One tab stop: that of the option at the
                                  // keys' place (the first choice until they
                                  // move), else the first option's.
                                  tabbable:
                                    index === Math.max(selectSheet.place, 0),
                                },
                              }),
                            ]
                      )
                  : undefined,
              });

        // A state in place of the options sits where they would, centered in
        // the space a sheet that holds its height keeps for them.
        const inListArea = (state: View.Input<M>) =>
          h.div.pipe(sx(styles.state)).children(state);
        const body = () => {
          if (pending) {
            return Stack(h, { gap: 12 })
              .pipe(
                sx([
                  loadingStyles.placeholder,
                  !shown && loadingStyles.reserved,
                ])
              )
              .attrs({
                role: shown ? "status" : undefined,
                "aria-label": shown ? (loadingLabel ?? listLabel) : undefined,
                "aria-busy": "true",
                "aria-hidden": shown ? undefined : "true",
              })
              .children(
                ...["a", "b", "c"].map((id) =>
                  Stack(h, { direction: "row", align: "center", gap: 12 })
                    .key(id)
                    .children(
                      Skeleton(h, { shape: "circle", size: "md" }),
                      Skeleton(h, { shape: "line", width: "half" })
                    )
                )
              );
          }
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
          // The options' badge hints open as a group, sooner than a lone one.
          const region = h.div.pipe(
            sx([styles.list, revealed && loadingStyles.reveal])
          );
          return (
            search === undefined ? region : selectSheet.listbox(region)
          ).children(TooltipGroup(h, list));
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
            id: h.id(key),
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
            titleStatus: BusyPresentation(h, {
              key: `${key}:refresh`,
              props: {
                key: query,
                busy: waiting && showsOptions,
                mode: "refresh",
              },
              view: ({ shown }) =>
                shown && showsOptions
                  ? Spinner(h, {
                      size: "sm",
                      ...(loadingLabel === undefined
                        ? {}
                        : { label: loadingLabel }),
                    })
                  : h.span.attr("hidden", ""),
            }),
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
              body(),
            ],
            footer: footer?.map((action) =>
              Button(h, {
                label: action.label,
                variant: action.variant ?? "secondary",
                onPress: action.onPress,
                onIntent: action.onIntent,
                loading: action.loading ?? false,
                disabled: action.disabled ?? false,
              })
            ),
          },
        });
      },
    });
  };
  return BusyPresentation(h, {
    key: `${key}:options`,
    props: {
      key: open ? `query:${query}` : "closed",
      busy: waiting && flat.length === 0,
      mode: "load",
    },
    view: renderSheet,
  });
};

const styles = stylex.create({
  field: { flexGrow: 1, minWidth: 0 },
  // Lays its badge out as the badge alone would be.
  hintTrigger: { display: "flex" },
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
