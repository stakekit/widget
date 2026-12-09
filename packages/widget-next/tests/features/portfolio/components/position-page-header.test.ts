import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component, Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { PositionPageHeader } from "../../../../src/features/portfolio/components/position-page-header.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";

describe("PositionPageHeader", () => {
  it.effect("goes back to the positions list", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PositionPageHeader, {
        back: "PositionsList",
        title: "Lido",
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send({ _tag: "PressedBack" })
        .expectExact(TrackEvent, Router.Push)
        .resolve(TrackEvent, Component.noop)
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect("steps back through history while a flow runs", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PositionPageHeader, {
        back: "History",
        title: null,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send({ _tag: "PressedBack" })
        .expectExact(TrackEvent, Router.Back)
        .resolve(TrackEvent, Component.noop)
        .resolve(Router.Back, "navigated");
    })
  );
});
