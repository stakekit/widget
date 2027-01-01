import * as stylex from "@stylexjs/stylex";
import { Effect, Equal, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import {
  VirtualList as KitVirtualList,
  VirtualListProps,
  VirtualListScrollTo,
} from "effect/ui/kit";

import { scrollStyles } from "../primitives/scroll.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { layer } from "../tokens/layer.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { scrollAreaMaxHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { BusyPresentation } from "./delayed-busy.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { scrollFadeVars } from "./scroll-area.stylex.ts";
import {
  scrollPaneMaxHeightStyles,
  scrollPaneStyles,
} from "./scroll-pane-styles.ts";
import { Spinner } from "./spinner.ts";

/**
 * A titled run of items; its title heads the run in the list. With
 * `leading`, such as the token's avatar, the title shows in normal case
 * after it; `caption`, such as "from 0.02%", aligns to the header's end.
 */
export type VirtualListGroup<M, T> = Readonly<{
  key: string;
  label: string;
  /** Identifies the in-list header, not its pinned copy. */
  testId?: string | undefined;
  /**
   * Drawn once in the title's row and again while the title is pinned, each
   * time with its own `key` for the component it draws.
   */
  leading?: ((key: string) => View.Input<M>) | undefined;
  caption?: string | undefined;
  items: ReadonlyArray<T>;
}>;

type ItemsOrGroups<M, T> =
  | Readonly<{ items: ReadonlyArray<T>; groups?: never; stickyHeaders?: never }>
  | Readonly<{
      groups: ReadonlyArray<VirtualListGroup<M, T>>;
      items?: never;
      /** Keeps the current group's title at the top while its items scroll. */
      stickyHeaders?: boolean;
    }>;

/** An option's element, such as a `ListRow` drawn as an option. */
type OptionElement<M> = Html.Element<
  M,
  never,
  Html.EventsOf<"div">,
  HTMLDivElement,
  "div"
>;

/** The first visible row and how far its top has scrolled out of view. */
type ListAnchor = Readonly<{ key: string; offset: number }>;

type ListOrListbox<M, T> =
  | Readonly<{
      listRole?: "list";
      /**
       * `index` counts items across groups; group titles do not count.
       * Each row can carry the list's ordered keys and, with `restore`, the
       * current place when pressed, without sending every scroll to the page.
       */
      renderItem: (
        item: T,
        index: number,
        visit: Readonly<{
          anchor: ListAnchor | null;
          order: ReadonlyArray<string>;
        }>
      ) => View.Input<M>;
      /** Track the place, starting at this row on mount; null starts at the top. */
      restore?: ListAnchor | null;
      renderOption?: never;
      multiselectable?: never;
    }>
  | Readonly<{
      /**
       * The rows are options a combobox or listbox owner selects. The owner
       * keeps the keyboard, so the scrolling region is no tab stop.
       */
      listRole: "listbox";
      restore?: never;
      /** The option's own element, with the `option` role. */
      renderOption: (item: T, index: number) => OptionElement<M>;
      renderItem?: never;
      /** Whether the listbox takes several choices. */
      multiselectable?: boolean;
      /**
       * Controls for an option, such as a copy button, which the option may
       * not hold: a listbox holds options only. They draw in a layer after
       * the listbox, each over its anchor in the option, the element marked
       * with `rowActionAnchor` and the control's place in this array, and
       * scroll with it. Their own tab stops are the caller's to keep.
       */
      renderActions?:
        | ((item: T, index: number) => ReadonlyArray<View.Input<M>>)
        | undefined;
    }>;

/**
 * The attribute marking where in an option its control from `renderActions`
 * draws: its value is the control's place in that array. The anchor holds
 * the room the control takes, so the option lays out around it.
 */
export const rowActionAnchor = "data-row-action-anchor";

/**
 * Where each control of the action layer draws, from the layer's start,
 * by its `rowActionKey`. A list: a record in a component's parts loses
 * the view's requirements type.
 */
const RowActionPlaces = Schema.Array(
  Schema.Struct({ key: Schema.String, x: Schema.Number, y: Schema.Number })
);
type RowActionPlaces = typeof RowActionPlaces.Type;

/** The key of a row's control in `RowActionPlaces`. */
const rowActionKey = (rowKey: string, action: string) => `${rowKey}:${action}`;

/**
 * Measures where each anchor in view sits from the action layer, as rows
 * render, leave or resize and as the list resizes. The layer scrolls with
 * the rows, so a scroll moves nothing. Places are in the layer's own
 * pixels, which a scaled ancestor shrinks or grows on screen: its scale
 * is taken out, so a control lands on its anchor however it is drawn.
 */
const PlaceRowActions = Mount.makeStream(
  "PlaceRowActions",
  {},
  (layer: HTMLElement) =>
    Stream.callback<RowActionPlaces>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const region = layer.parentElement ?? layer;
          const list =
            region.querySelector<HTMLElement>('[role="listbox"]') ?? layer;
          let last: RowActionPlaces | undefined;
          const place = () => {
            const origin = layer.getBoundingClientRect();
            // The region's size on screen over its own: an ancestor's scale.
            const drawn = region.getBoundingClientRect();
            const scaleX =
              region.offsetWidth === 0 ? 1 : drawn.width / region.offsetWidth;
            const scaleY =
              region.offsetHeight === 0
                ? 1
                : drawn.height / region.offsetHeight;
            const places = Array.from(
              list.querySelectorAll<HTMLElement>(
                `[data-key] [${rowActionAnchor}]`
              ),
              (anchor) => {
                const box = anchor.getBoundingClientRect();
                return {
                  key: rowActionKey(
                    anchor.closest<HTMLElement>("[data-key]")?.dataset["key"] ??
                      "",
                    anchor.getAttribute(rowActionAnchor) ?? ""
                  ),
                  x: (box.left - origin.left) / scaleX,
                  y: (box.top - origin.top) / scaleY,
                };
              }
            );
            if (Equal.equals(places, last)) return;
            last = places;
            Queue.offerUnsafe(queue, places);
          };
          const resizes = new ResizeObserver(place);
          resizes.observe(list);
          resizes.observe(region);
          // The rows' own changes and the list's padding as rows come and go.
          const rows = new MutationObserver(place);
          rows.observe(list, {
            attributeFilter: ["style"],
            childList: true,
            subtree: true,
          });
          place();
          return [resizes, rows] as const;
        }),
        (observers) =>
          Effect.sync(() => {
            for (const observer of observers) observer.disconnect();
          })
      )
    )
);

/** The pinned group title's height, which covers the rows under it. */
const MeasurePinnedTitle = Mount.makeStream(
  "MeasurePinnedTitle",
  {},
  (title: HTMLElement) =>
    Stream.callback<number>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const resizes = new ResizeObserver(() =>
            Queue.offerUnsafe(queue, title.offsetHeight)
          );
          resizes.observe(title);
          return resizes;
        }),
        (resizes) => Effect.sync(() => resizes.disconnect())
      )
    )
);

export type VirtualListOptions<M, T> = ItemsOrGroups<M, T> &
  ListOrListbox<M, T> &
  Readonly<{
    /** Tells two lists under one parent apart. */
    key?: string;
    /**
     * Names the scrolling region, which keyboard users focus to scroll, or
     * the listbox.
     */
    label: string;
    getKey: (item: T) => string;
    /** A row's expected height in pixels until it is measured. */
    estimateSize?: number;
    /** Caps the height; unset, the list fills its parent's height. */
    maxHeight?: keyof typeof scrollPaneMaxHeightStyles;
    /**
     * With `maxHeight`, the list still asks its column for no more than the
     * cap (or its rows' height when shorter), but grows past it into the
     * space the column has left, and shrinks below it when the column is
     * shorter. Its parent must be a column that stretches.
     */
    grow?: boolean;
    /**
     * The item, by the same index as `renderItem`, scrolled into view each
     * time another one becomes it, such as the one arrow keys select.
     */
    activeIndex?: number | undefined;
    /**
     * The item in view as the list mounts, such as the current choice; unset,
     * the active one. A later change scrolls nothing.
     */
    initialIndex?: number | undefined;
    /**
     * Names the result set the items are, such as the query they match: a
     * new one shows from its top. Otherwise the rows in view stay in place
     * as others come and go.
     */
    resultsKey?: string;

    /** The list element's id, for the control that owns it. */
    listId?: string;
    /**
     * Sent when the last row is in view while `hasMore` is set and no page
     * is loading: as it scrolls into view, and again as loading ends with it
     * still there.
     */
    onEndReached?: M | undefined;
    /**
     * Whether the next page may be asked for. Unset it once a page fails to
     * load, or the list asks for that page again and again.
     */
    hasMore?: boolean;
    /** Shows a spinner under the rows and holds `onEndReached`. */
    loadingMore?: boolean;
    /** Names the spinner while more items load. */
    loadingMoreLabel?: string | undefined;
  }>;

type Row<M, T> =
  | Readonly<{
      kind: "header";
      key: string;
      group: Omit<VirtualListGroup<M, T>, "items">;
    }>
  | Readonly<{ kind: "item"; key: string; item: T; index: number }>;

const toRows = <M, T>(
  options: ItemsOrGroups<M, T>,
  getKey: (item: T) => string
): ReadonlyArray<Row<M, T>> => {
  if (options.groups === undefined) {
    return options.items.map((item, index) => ({
      kind: "item",
      key: getKey(item),
      item,
      index,
    }));
  }
  const groups = options.groups;
  // Where each group's items start, counted across groups.
  const starts = groups.map((_, index) =>
    groups.slice(0, index).reduce((sum, group) => sum + group.items.length, 0)
  );
  return groups.flatMap(
    ({ items, ...group }, groupIndex): ReadonlyArray<Row<M, T>> => [
      { kind: "header", key: `group:${group.key}`, group },
      ...items.map((item, offset): Row<M, T> => ({
        kind: "item",
        key: getKey(item),
        item,
        index: (starts[groupIndex] ?? 0) + offset,
      })),
    ]
  );
};

/** A group's title, after its avatar, with its caption at the end. */
const groupHeader = <M>(
  h: Html.H<M>,
  group: Omit<VirtualListGroup<M, unknown>, "items">,
  place: "row" | "pinned"
) =>
  Stack(h, { direction: "row", align: "center", gap: 8 }).children(
    group.leading === undefined
      ? null
      : // The label names the group; its avatar is decoration.
        h.span
          .attr("aria-hidden", "true")
          .pipe(sx(styles.headerLeading))
          .children(group.leading(`${group.key}:${place}`)),
    h.span.pipe(sx(styles.headerLabel)).children(
      group.leading === undefined
        ? Text(h, {
            variant: "overline",
            tone: "muted",
            as: "div",
            truncate: true,
          }).children(group.label)
        : Text(h, { weight: "medium", truncate: true }).children(group.label)
    ),
    group.caption === undefined
      ? null
      : h.span.pipe(sx(styles.headerCaption)).children(
          Text(h, {
            variant: "caption",
            tone: "muted",
            numeric: true,
          }).children(group.caption)
        )
  );

const PositionMessage = UiSchema.TaggedEnum({
  Scrolled: {
    first: Schema.Number,
    firstOffset: Schema.Number,
    last: Schema.Number,
    scrolling: Schema.Boolean,
  },
  PlacedActions: { places: RowActionPlaces },
  MeasuredPinnedTitle: { height: Schema.Number },
  ChangedList: {
    /** Another result set shows. */
    replaced: Schema.Boolean,
    /** Another row is the active one. */
    activated: Schema.Boolean,
    /** The end may ask for more again, such as once a page loaded. */
    reopened: Schema.Boolean,
  },
});

const PositionEvents = UiSchema.TaggedEnum({ EndReached: {} });

/**
 * Whether the last row is in view with no scroll going on: a scroll to the
 * end asks for more once, as it comes to rest.
 */
const restsAtEnd = (rows: number, last: number, scrolling: boolean) =>
  !scrolling && rows > 0 && last >= rows - 1;

/**
 * Brings the row with `key` into view by its nearest edge, its top clear of
 * `covered` pixels at the list's top.
 */
const nearest = (key: string, covered: number): VirtualListScrollTo => ({
  target: { _tag: "Key", key, offset: -covered },
  align: "nearest",
});

/**
 * The kit list with the first row in view, whose group's title is pinned
 * over the rows, where the list was last asked to scroll, and where each
 * row's actions draw. Headless: `VirtualList` draws it.
 */
const VirtualListPosition = Html.component({
  name: "VirtualListPosition",
  props: Schema.Struct({
    list: VirtualListProps,
    /** How many rows the list has. */
    rows: Schema.Number,
    /** Whether the last row in view asks for more. */
    endable: Schema.Boolean,
    /** Where the list opens; null at its top. */
    opensAt: Schema.NullOr(VirtualListScrollTo),
    /** The row to keep in view, by its key. */
    activeKey: Schema.NullOr(Schema.String),
    resultsKey: Schema.String,
  }),
  model: Schema.Struct({
    first: Schema.NullOr(Schema.Number),
    firstOffset: Schema.Number,
    last: Schema.Number,
    scrolling: Schema.Boolean,
    /** How much of the top the pinned title covers; 0 until one shows. */
    pinnedHeight: Schema.Number,
    scrollTo: Schema.NullOr(VirtualListScrollTo),
    actionPlaces: RowActionPlaces,
  }),
  message: PositionMessage,
  events: PositionEvents,
}).make({
  init: ($) => ({
    first: null,
    firstOffset: 0,
    last: -1,
    scrolling: false,
    pinnedHeight: 0,
    scrollTo: $.props.opensAt,
    actionPlaces: [],
  }),
  onPropsChange: (props, previous) => {
    const replaced = props.resultsKey !== previous.resultsKey;
    const activated =
      props.activeKey !== null && props.activeKey !== previous.activeKey;
    const reopened = props.endable && !previous.endable;
    return replaced || activated || reopened
      ? PositionMessage.ChangedList({ replaced, activated, reopened })
      : undefined;
  },
  update: {
    Scrolled: ($, { first, firstOffset, last, scrolling }) => {
      const next = $.evolve({ first, firstOffset, last, scrolling });
      return $.props.endable && restsAtEnd($.props.rows, last, scrolling)
        ? next.emit(PositionEvents.EndReached())
        : next;
    },
    PlacedActions: ($, { places }) => $.evolve({ actionPlaces: places }),
    MeasuredPinnedTitle: ($, { height }) => $.evolve({ pinnedHeight: height }),
    ChangedList: ($, { replaced, activated, reopened }) => {
      const { activeKey, list, resultsKey, rows } = $.props;
      const { first, last, pinnedHeight, scrolling } = $.model;
      const requested = (): VirtualListScrollTo | null => {
        if (replaced) {
          return { target: { _tag: "Offset", offset: 0 }, id: resultsKey };
        }
        if (!activated || activeKey === null) return $.model.scrollTo;
        // A row nearer the top comes in from above, under the pinned title.
        const covered =
          first !== null &&
          (list.keys?.indexOf(activeKey) ?? -1) * 2 < first + last;
        return nearest(activeKey, covered ? pinnedHeight : 0);
      };
      const next = $.evolve({ scrollTo: requested() });
      return reopened && restsAtEnd(rows, last, scrolling)
        ? next.emit(PositionEvents.EndReached())
        : next;
    },
  },
  parts: (p, model) =>
    p.child(KitVirtualList, {
      props: {
        ...p.props.list,
        ...(model.scrollTo === null ? {} : { scrollTo: model.scrollTo }),
      },
      onEmit: {
        Scrolled: ({ first, firstOffset, last, scrolling }) =>
          PositionMessage.Scrolled({ first, firstOffset, last, scrolling }),
      },
      parts: (list) => ({
        ...list,
        first: model.first,
        firstOffset: model.firstOffset,
        /** Where each row's control draws. */
        actionPlaces: model.actionPlaces,
        /** The action layer, whose controls it keeps over their anchors. */
        actionLayer: p.part("div", (b) =>
          b.onMount(
            PlaceRowActions().pipe(
              Mount.map((places) => PositionMessage.PlacedActions({ places }))
            )
          )
        ),
        /** The pinned title, measured so rows scroll clear of it. */
        pinnedTitle: p.part("div", (b) =>
          b.onMount(
            MeasurePinnedTitle().pipe(
              Mount.map((height) =>
                PositionMessage.MeasuredPinnedTitle({ height })
              )
            )
          )
        ),
      }),
    }),
});

/**
 * A long list that renders only the rows in view (kit `VirtualList`), in a
 * focusable scrolling region. Rows are measured, so they may wrap and grow
 * as the container narrows. The region is a size container, so its rows'
 * container sizes follow the list's width. Items may come in titled groups,
 * whose current title sticks to the top while its items scroll, and more
 * load when the last row scrolls into view. An edge that cuts rows off
 * fades them out; a sticky group title marks the top edge instead.
 */
export const VirtualList = <M, T>(
  h: Html.H<M>,
  options: VirtualListOptions<M, T>
) => {
  const {
    key,
    label,
    getKey,
    estimateSize = 64,
    maxHeight,
    grow = false,
    activeIndex,
    initialIndex = activeIndex,
    resultsKey = "",
    restore,
    listId,
    onEndReached,
    hasMore = false,
    loadingMore = false,
    loadingMoreLabel,
  } = options;
  const rows = toRows(options, getKey);
  const keys = rows.map((row) => row.key);
  const listbox = options.listRole === "listbox";
  const renderActions =
    options.listRole === "listbox" ? options.renderActions : undefined;
  const sticky = options.stickyHeaders === true;
  const headers = rows.flatMap((row, index) =>
    row.kind === "header" ? [index] : []
  );
  const itemCount = rows.length - headers.length;
  const keyAt = (index: number | undefined) =>
    index === undefined
      ? null
      : (rows.find((row) => row.kind === "item" && row.index === index)?.key ??
        null);
  const opensAt = (): VirtualListScrollTo | null => {
    if (restore) return { target: { _tag: "Key", ...restore } };
    const initialKey = keyAt(initialIndex);
    return initialKey === null ? null : nearest(initialKey, 0);
  };
  return VirtualListPosition(h, {
    ...(key === undefined ? {} : { key }),
    props: {
      rows: rows.length,
      endable: onEndReached !== undefined && hasMore && !loadingMore,
      opensAt: opensAt(),
      activeKey: keyAt(activeIndex),
      resultsKey,
      list: {
        keys,
        itemSize: estimateSize,
        overscan: 8,
        // While more may load, the set's size is unknown.
        ...(hasMore ? { setSize: -1 } : {}),
        ...(restore === undefined ? {} : { trackScroll: true }),
        ...(listbox ? { scrollContainer: "nearest" } : {}),
      },
    },
    onEmit: { EndReached: () => onEndReached },
    view: (list) => {
      const fade = dynamicStyles.fade(
        sticky || list.atStart ? 0 : 24,
        list.atEnd ? 0 : 24
      );
      // At both its ends at once, the list fits. Marked as the kit marks a
      // `ScrollArea`, which `scrollPaneStyles.pane` reads.
      const overflowMark = list.atStart && list.atEnd ? undefined : "";
      const regionStyles = sx([
        scrollPaneStyles.pane,
        styles.root,
        scrollStyles.stableGutter,
        focusRingStyles.visible,
        focusRingStyles.inset,
        fade,
        maxHeight && scrollPaneMaxHeightStyles[maxHeight],
        maxHeight && grow && styles.grow,
        maxHeight && grow && growBasisStyles[maxHeight],
        renderActions !== undefined && styles.withActions,
      ]);
      const first = list.first;
      const firstRow =
        restore !== undefined && first !== null && !list.atStart
          ? rows[first]
          : undefined;
      const anchor =
        firstRow === undefined
          ? null
          : { key: firstRow.key, offset: list.firstOffset };
      const visit = { anchor, order: keys };
      const listElement = list
        .list(
          h.div
            .attrs({
              id: listId,
              ...(listbox
                ? {
                    role: "listbox",
                    "aria-label": label,
                    "aria-multiselectable":
                      options.multiselectable === true ? "true" : undefined,
                  }
                : {}),
            })
            .pipe(sx(styles.list))
        )
        .children(
          list.items.map((rowIndex) => {
            const row = rows[rowIndex];
            if (row === undefined) return null;
            if (row.kind === "item" && options.listRole === "listbox") {
              return list.item({
                element: options
                  .renderOption(row.item, row.index)
                  .key(row.key)
                  // Over the kit's own, which count the titles too.
                  .forward((option) =>
                    option.attrs({
                      "aria-posinset": String(row.index + 1),
                      "aria-setsize": String(hasMore ? -1 : itemCount),
                    })
                  ),
                index: rowIndex,
              });
            }
            // The kit says where each row is in the set, so a title is a
            // row of it too: a list's item. A listbox holds only options,
            // which name their group themselves (`ListRow`'s `groupLabel`),
            // so there the title is shown but not announced.
            return list
              .item({
                element: h.div
                  .key(row.key)
                  .attr(
                    "data-testid",
                    row.kind === "header" ? row.group.testId : undefined
                  )
                  .attrs(
                    row.kind === "header" && listbox
                      ? { role: "presentation", "aria-hidden": "true" }
                      : { role: "listitem" }
                  )
                  .pipe(sx(row.kind === "header" && styles.header)),
                index: rowIndex,
              })
              .children(
                row.kind === "header"
                  ? groupHeader(h, row.group, "row")
                  : options.renderItem?.(row.item, row.index, visit)
              );
          })
        );
      const loadingRow = BusyPresentation(h, {
        key: "pagination",
        props: { key: "more", busy: loadingMore, mode: "refresh" },
        view: ({ shown }) =>
          shown
            ? h.div
                .pipe(sx(styles.loadingMore))
                .children(
                  Spinner(
                    h,
                    loadingMoreLabel === undefined
                      ? {}
                      : { label: loadingMoreLabel }
                  )
                )
            : h.div.attr("hidden", ""),
      });
      // The current group's title, over the rows scrolling under it. It is
      // drawn apart from the rows: the kit takes the space between all rows
      // from where two of them are drawn, so a title stuck to the top, away
      // from the row before it, would stretch the whole list. Its own row is
      // the announced one. At the start the first title is in its place.
      const pinnedRow =
        sticky && first !== null && !list.atStart
          ? rows[headers.findLast((index) => index <= first) ?? -1]
          : undefined;
      const pinnedTitle =
        pinnedRow?.kind === "header"
          ? h.div
              .attr("aria-hidden", "true")
              .pipe(sx(styles.pinned))
              .children(
                list
                  .pinnedTitle(
                    h.div.pipe(sx([styles.header, styles.pinnedTitle]))
                  )
                  .children(groupHeader(h, pinnedRow.group, "pinned"))
              )
          : null;
      const placed = new Map(
        list.actionPlaces.map((place) => [place.key, place] as const)
      );
      // Outside the listbox, which holds options only, and over the rows.
      const actionLayer =
        renderActions === undefined
          ? null
          : list.actionLayer(h.div.pipe(sx(styles.actionLayer))).children(
              list.items.flatMap((rowIndex) => {
                const row = rows[rowIndex];
                if (row?.kind !== "item") return [];
                return renderActions(row.item, row.index).map(
                  (control, place) => {
                    const key = rowActionKey(row.key, String(place));
                    const at = placed.get(key);
                    return h.div
                      .key(key)
                      .attrs({ "data-row-key": row.key })
                      .pipe(
                        sx([
                          styles.rowAction,
                          at !== undefined &&
                            dynamicStyles.rowAction(at.x, at.y),
                        ])
                      )
                      .children(control);
                  }
                );
              })
            );
      // As a listbox the owner keeps the keyboard, so the region is neither
      // a tab stop, where the arrow keys would scroll but not select, nor a
      // second named landmark.
      return listbox
        ? h.div
            .attr("tabindex", "-1")
            .attr("data-has-overflow-y", overflowMark)
            .pipe(regionStyles)
            .children(pinnedTitle, listElement, actionLayer, loadingRow)
        : list
            .viewport(h.div.attrs({ role: "region", "aria-label": label }))
            // Always a tab stop, so the keyboard reaches it before it is
            // measured to overflow.
            .attr("tabindex", "0")
            .attr("data-has-overflow-y", overflowMark)
            .pipe(regionStyles)
            .children(pinnedTitle, listElement, loadingRow);
    },
  });
};

const styles = stylex.create({
  // The action layer's controls are placed from the region's top.
  withActions: { position: "relative" },
  // No box: each control sits where its anchor is, measured from here.
  actionLayer: {
    position: "absolute",
    height: 0,
    left: 0,
    top: 0,
    width: 0,
  },
  // Hidden until placed over its anchor.
  rowAction: {
    display: "flex",
    position: "absolute",
    visibility: "hidden",
    left: 0,
    top: 0,
  },
  root: {
    containerType: "inline-size",
    flexGrow: 1,
    scrollbarWidth: "thin",
    height: "100%",
    minHeight: 0,
    overflowY: "auto",
    width: "100%",
  },
  // Grown, it lifts its cap: its flex basis is what it asks for, and the
  // column's leftover space is what it takes beyond that. Its minimum stays
  // 0, so a shorter column shrinks it.
  grow: { maxHeight: "none", minHeight: 0 },
  list: { width: "100%" },
  // Takes no room, so the rows below it keep their place; its title hangs
  // from it over them.
  pinned: {
    position: "sticky",
    zIndex: layer.sticky,
    height: 0,
    top: 0,
  },
  pinnedTitle: { insetInline: 0, position: "absolute", top: 0 },
  header: {
    // As a `ListRow`'s corners, so where its fill shows, as over a pane of
    // another color, it reads as one of the list's shapes.
    borderRadius: radius.control,
    paddingBlock: space[8],
    // As a `ListRow`'s, so a title lines up with its rows' avatars.
    paddingInline: space[12],
    backgroundColor: color.background,
    boxSizing: "border-box",
  },
  headerLeading: { display: "flex", flexShrink: 0 },
  headerLabel: { flexGrow: 1, minWidth: 0 },
  headerCaption: { flexShrink: 0, whiteSpace: "nowrap" },
  loadingMore: {
    paddingBlock: space[16],
    display: "flex",
    justifyContent: "center",
  },
});

// Grown, the list asks for up to its cap.
const growBasisStyles = stylex.create({
  sm: { flexBasis: scrollAreaMaxHeight.sm },
  md: { flexBasis: scrollAreaMaxHeight.md },
  lg: { flexBasis: scrollAreaMaxHeight.lg },
});

const dynamicStyles = stylex.create({
  // How far the rows run past each edge, which sets its fade
  // (`scrollPaneStyles.pane`): the whole fade while rows lie past it.
  fade: (start: number, end: number) => ({
    [scrollFadeVars.start]: `${start}px`,
    [scrollFadeVars.end]: `${end}px`,
  }),
  // Over its anchor, measured from the action layer (`PlaceRowActions`).
  rowAction: (x: number, y: number) => ({
    transform: `translate(${x}px, ${y}px)`,
    visibility: "visible",
  }),
});
