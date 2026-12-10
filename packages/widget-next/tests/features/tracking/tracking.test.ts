import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";

import {
  TrackEvent,
  trackEvent,
  trackPage,
  trackPageOf,
} from "../../../src/features/tracking/components/tracking.ts";
import { TrackingService } from "../../../src/services/tracking/tracking-service.ts";

type Sent = ReadonlyArray<readonly [string, unknown]>;

/** A tracking service that records what the page sends. */
const recordingTracking = () => {
  const sent: Array<readonly [string, unknown]> = [];
  const layer = Layer.succeed(
    TrackingService,
    TrackingService.of({
      trackEvent: (event, properties?: unknown) =>
        Effect.sync(() => sent.push([event, properties])),
      trackPageView: (page, properties?: unknown) =>
        Effect.sync(() => sent.push([page, properties])),
    })
  );
  return { sent: (): Sent => sent, layer };
};

const PageMessage = UiSchema.TaggedEnum({
  Rendered: {},
  LoadedYield: { name: Schema.String },
  PressedTab: {},
});

/** A position page: reports its view with the yield it shows. */
const PositionPage = Html.component({
  name: "PositionPage",
  model: Schema.Struct({
    renders: Schema.Number,
    yieldName: Schema.UndefinedOr(Schema.String),
  }),
  message: PageMessage,
}).make({
  init: () => ({ renders: 0, yieldName: undefined }),
  update: {
    Rendered: ($) => $.evolve({ renders: (renders) => renders + 1 }),
    LoadedYield: ($, { name }) => $.evolve({ yieldName: () => name }),
    PressedTab: ($) =>
      $.run(trackEvent("tabClicked", { selected: "positions" })),
  },
  subscriptions: ({ model }) => [
    trackPage("positionDetails", { yield: model.yieldName }),
  ],
  view: (h, { renders }) => h.p.children(String(renders)),
});

/** The page with its real `TrackEvent` over the recording tracking. */
const Page = Component.provide(PositionPage, TrackEvent.layer);

const tracking = recordingTracking();

layer(tracking.layer.pipe(Layer.provideMerge(TestHost.layer())))(
  "trackPage",
  (it) => {
    it.effect(
      "reports a page once while it re-renders, and again for new properties",
      () =>
        Effect.gen(function* () {
          const root = yield* TestHost.mount(Page, {});
          yield* TestHost.settle;

          root.send(PageMessage.Rendered());
          root.send(PageMessage.Rendered());
          yield* TestHost.settle;
          assert.deepStrictEqual(tracking.sent(), [
            ["positionDetails", { yield: undefined }],
          ]);

          root.send(PageMessage.LoadedYield({ name: "Ethereum" }));
          yield* TestHost.settle;
          assert.deepStrictEqual(tracking.sent(), [
            ["positionDetails", { yield: undefined }],
            ["positionDetails", { yield: "Ethereum" }],
          ]);
        })
    );
  }
);

const events = recordingTracking();

layer(events.layer.pipe(Layer.provideMerge(TestHost.layer())))(
  "trackEvent",
  (it) => {
    it.effect("sends the event with its properties through tracking", () =>
      Effect.gen(function* () {
        const root = yield* TestHost.mount(Page, {});
        yield* TestHost.settle;

        root.send(PageMessage.PressedTab());
        yield* TestHost.settle;

        assert.deepStrictEqual(events.sent().slice(1), [
          ["tabClicked", { selected: "positions" }],
        ]);
      })
    );
  }
);

/** A page reporting its view once per yield id, with the yield's name. */
const SubjectPage = Html.component({
  name: "SubjectPage",
  model: Schema.Struct({ yieldId: Schema.String, yieldName: Schema.String }),
  message: UiSchema.TaggedEnum({
    Renamed: { name: Schema.String },
    Moved: { yieldId: Schema.String },
  }),
}).make({
  init: () => ({ yieldId: "a", yieldName: "Ethereum" }),
  update: {
    Renamed: ($, { name }) => $.evolve({ yieldName: () => name }),
    Moved: ($, { yieldId }) => $.evolve({ yieldId: () => yieldId }),
  },
  subscriptions: ({ model }) => [
    trackPageOf("positionDetails", model.yieldId, { yield: model.yieldName }),
  ],
  view: (h) => h.p.children("page"),
});

const subjects = recordingTracking();

layer(subjects.layer.pipe(Layer.provideMerge(TestHost.layer())))(
  "trackPageOf",
  (it) => {
    it.effect("reports once per subject, whatever its properties become", () =>
      Effect.gen(function* () {
        const root = yield* TestHost.mount(SubjectPage, {});
        yield* TestHost.settle;

        root.send({ _tag: "Renamed", name: "Ether" });
        yield* TestHost.settle;
        assert.deepStrictEqual(subjects.sent(), [
          ["positionDetails", { yield: "Ethereum" }],
        ]);

        root.send({ _tag: "Moved", yieldId: "b" });
        yield* TestHost.settle;
        assert.deepStrictEqual(subjects.sent(), [
          ["positionDetails", { yield: "Ethereum" }],
          ["positionDetails", { yield: "Ether" }],
        ]);
      })
    );
  }
);
