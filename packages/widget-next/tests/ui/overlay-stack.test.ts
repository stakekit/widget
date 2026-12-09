import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import {
  makeOverlayStack,
  OverlayStack,
  overlayEntry,
} from "../../src/ui/composition.ts";

const PopupMessage = UiSchema.TaggedEnum({ Closed: {} });

/** A popup owner: open until Escape closes it through its own message. */
const Popup = Html.component({
  name: "Popup",
  props: Schema.Struct({ id: Schema.String }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PopupMessage,
}).make({
  init: () => ({ open: true }),
  update: { Closed: () => ({ open: false }) },
  subscriptions: ({ model, props }) => [
    model.open && overlayEntry(props.id, () => PopupMessage.Closed()),
  ],
  view: (h, { open }) =>
    h.p.attr("data-testid", h.props.id).children(open ? "open" : "closed"),
});

const Popups = Html.component({
  name: "Popups",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Popup(h, { key: "below", props: { id: "below" } }),
      Popup(h, { key: "top", props: { id: "top" } })
    ),
});

const stack = makeOverlayStack();

layer(
  Layer.succeed(OverlayStack, stack).pipe(Layer.provideMerge(TestHost.layer())),
  { buildPerTest: true }
)("OverlayStack", (it) => {
  it.effect("closes the topmost open popup through its owner on Escape", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Popups, {});
      assert.isTrue(stack.isOpen());

      stack.escape();
      yield* play.expect(Locator.testId("top")).toHaveText("closed");
      yield* play.expect(Locator.testId("below")).toHaveText("open");

      stack.escape();
      yield* play.expect(Locator.testId("below")).toHaveText("closed");
      assert.isFalse(stack.isOpen());
    })
  );
});
