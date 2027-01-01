import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";

import { LeaveConfirmationDialog } from "../../../src/features/leave-confirmation/views.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";

/** A flow asking before it is left. */
const AskingFlow = Html.component({
  name: "AskingFlow",
  props: Schema.Struct({
    resumable: Schema.Boolean,
    requestOpen: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Literals(["Leave", "Stay"]),
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    LeaveConfirmationDialog(h, {
      translator: standaloneTranslator(),
      open: true,
      ...h.props,
      onLeave: "Leave",
      onStay: "Stay",
    }),
});

const dialog = HtmlLocator.role("alertdialog", {
  name: "Leave this transaction?",
});

describe("Leave Confirmation dialog", () => {
  it.effect(
    "says an action that continues from Activity can be finished later",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(AskingFlow, {
          requestOpen: false,
          resumable: true,
        });
        s.expect(dialog).toHaveText(
          /^(?![\s\S]*start again)[\s\S]*If you leave now, you can finish the remaining steps later from Activity\./
        );
      })
  );

  it.effect.each([
    [false, "any steps after it won't be completed."],
    [true, "you can finish any steps after it later from Activity."],
  ] as const)(
    "says a request the wallet has not answered can still be approved there (resumable: %s)",
    ([resumable, rest]) =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(AskingFlow, {
          requestOpen: true,
          resumable,
        });
        s.expect(dialog).toHaveText(
          new RegExp(
            `The request is still open in your wallet and can still be approved there\\. If you leave now, ${RegExp.escape(rest)}`
          )
        );
      })
  );

  it.effect("never tells the user to start again", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AskingFlow, {
        requestOpen: false,
        resumable: false,
      });
      s.expect(dialog).toHaveText(
        /^(?![\s\S]*(?:start again|Activity))[\s\S]*If you leave now, its remaining steps won't be completed\./
      );
    })
  );
});
