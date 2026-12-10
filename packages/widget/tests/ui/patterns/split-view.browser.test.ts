import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { Html } from "effect/ui/html";

import { Grid, SplitView, Text, WidgetFrame } from "../../../src/ui/index.ts";
import { byTestId, mountView } from "../../support/mount-view.ts";

const step = <A>(f: () => Promise<A>) => Effect.promise(f);

const footer = { poweredByLabel: "Powered by", brandName: "Yield" };

const pane = <M>(h: Html.H<M>, testId: string, text: string, style?: string) =>
  Text(h, { as: "p" }).attrs({ "data-testid": testId, style }).children(text);

// A wide frame holding a split view, in a host box of the given width. The
// secondary pane is taller than the frame's least height, so the frame's
// height changes as the view splits and stacks.
const mountInFrame = (width: number, hostStyle?: string) =>
  mountView((h) =>
    h.div.attr("style", hostStyle).children(
      h.div
        .attrs({ "data-testid": "host", style: `width:${width}px` })
        .children(
          WidgetFrame(h, {
            ...footer,
            width: "wide",
            page: SplitView(h, {
              primary: pane(h, "primary", "Amount"),
              secondary: pane(h, "secondary", "Details", "height:1200px"),
              secondaryLabel: "Details",
            }),
          })
        )
    )
  );

const isSplit = (root: Element) => {
  const primaryRect = byTestId(root, "primary").getBoundingClientRect();
  const secondaryRect = byTestId(root, "secondary").getBoundingClientRect();
  return (
    secondaryRect.left >= primaryRect.right &&
    secondaryRect.top === primaryRect.top
  );
};

const resizeHost = (root: Element, width: number) => {
  const host = byTestId(root, "host");
  if (host instanceof HTMLElement) host.style.width = `${width}px`;
};

const nextFrame = step(() => {
  const { promise, resolve } = Promise.withResolvers<void>();
  requestAnimationFrame(() => resolve());
  return promise;
});

const pollSplit = (root: Element, split: boolean) =>
  step(() => expect.poll(() => isSplit(root)).toBe(split));

describe("SplitView in a WidgetFrame", () => {
  for (const { width, split } of [
    { width: 959, split: false },
    { width: 959.75, split: false },
    { width: 960, split: true },
    { width: 1000, split: true },
  ]) {
    it.live(`splits ${split} in a ${width} px frame`, () =>
      Effect.gen(function* () {
        const root = yield* mountInFrame(width);

        expect(isSplit(root)).toBe(split);
      })
    );
  }

  // Mounted on the other side of the split size, so the ResizeObserver path
  // marks the frame rather than the mount.
  for (const { from, width, split } of [
    { from: 1000, width: 959, split: false },
    { from: 900, width: 960, split: true },
  ]) {
    it.live(
      `splits ${split} after resizing from ${from} px to ${width} px`,
      () =>
        Effect.gen(function* () {
          const root = yield* mountInFrame(from);

          resizeHost(root, width);

          yield* pollSplit(root, split);
        })
    );
  }

  it.live("follows the frame across the split size as it resizes", () =>
    Effect.gen(function* () {
      const root = yield* mountInFrame(1000);
      expect(isSplit(root)).toBe(true);

      resizeHost(root, 900);
      yield* pollSplit(root, false);

      resizeHost(root, 1000);
      yield* pollSplit(root, true);
    })
  );

  // A host page whose error reporting listens on the window would log every
  // crossing of the split size.
  it.live("crosses the split size without a ResizeObserver loop error", () =>
    Effect.gen(function* () {
      const errors: Array<string> = [];
      const record = (event: ErrorEvent) => errors.push(event.message);
      window.addEventListener("error", record);
      yield* Effect.gen(function* () {
        const root = yield* mountInFrame(1000);

        resizeHost(root, 900);
        yield* pollSplit(root, false);
        yield* nextFrame;
        resizeHost(root, 1000);
        yield* pollSplit(root, true);
        yield* nextFrame;
        yield* nextFrame;
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => window.removeEventListener("error", record))
        )
      );

      expect(errors).toEqual([]);
    })
  );

  // A host that zooms its page draws the frame at another size on screen;
  // the split still reads the frame's CSS width, as the frame's layout does.
  for (const { zoom, width, split } of [
    { zoom: 0.75, width: 1000, split: true },
    { zoom: 1.25, width: 900, split: false },
  ]) {
    it.live(
      `splits ${split} in a ${width} px frame on a host page zoomed to ${zoom}`,
      () =>
        Effect.gen(function* () {
          const root = yield* mountInFrame(width, `zoom:${zoom}`);

          expect(isSplit(root)).toBe(split);
        })
    );
  }
});

// A split-keyed grid, as the Activity tab lays out its list and details.
const mountGridInFrame = (width: number, paneWidth?: number) =>
  mountView((h) =>
    h.div.attrs({ "data-testid": "host", style: `width:${width}px` }).children(
      WidgetFrame(h, {
        ...footer,
        width: "wide",
        // A size container narrower than the split size stands in for a
        // container query that reads less than the frame's CSS width.
        page: h.div
          .attr(
            "style",
            paneWidth === undefined
              ? undefined
              : `container-type:inline-size;width:${paneWidth}px`
          )
          .children(
            Grid(h, { columns: { base: 1, split: 2 } }).children(
              pane(h, "primary", "List"),
              pane(h, "secondary", "Details")
            )
          ),
      })
    )
  );

describe("Grid split columns", () => {
  for (const { width, split } of [
    { width: 900, split: false },
    { width: 1000, split: true },
  ]) {
    it.live(`uses its split columns ${split} in a ${width} px frame`, () =>
      Effect.gen(function* () {
        const root = yield* mountGridInFrame(width);

        yield* pollSplit(root, split);
      })
    );
  }

  it.live("follows the frame's split, not the nearest container query", () =>
    Effect.gen(function* () {
      const root = yield* mountGridInFrame(1000, 700);

      yield* pollSplit(root, true);
    })
  );
});
