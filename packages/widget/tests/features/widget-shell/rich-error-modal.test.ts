import { assert, describe, expect, it, layer } from "@effect/vitest";
import { Effect, Layer, SubscriptionRef } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Story } from "effect/ui/testing";

import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../../src/features/widget-instance/index.ts";
import {
  DismissRichError,
  RetryRichError,
  RichErrorModalNoDeps,
} from "../../../src/features/widget-shell/components/rich-error-modal.ts";
import { RichErrorService } from "../../../src/services/errors/rich-error-service.ts";
import type { RichError } from "../../../src/services/errors/rich-error.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { instanceSeed } from "../../support/instance-seed.ts";

const share: Effect.Effect<WidgetInstanceShare> = Effect.map(
  instanceSeed({ apiKey: "key" }),
  (seed) => ({
    configuration: seed.configuration,
    initParams: seed.initParams,
    translator: standaloneTranslator(),
    geoBlock: false,
  })
);

const known = { message: "ApiUnreachableError" };

describe("RichErrorModal", () => {
  it.effect(
    "offers Try again before the dismiss action when it can retry",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(RichErrorModalNoDeps, {});
        s.shared(WidgetInstanceKey, yield* share)
          .given({ error: known, canRetry: true })
          .expect(HtmlLocator.role("button", { name: "Try again" }))
          .toExist()
          .expect(HtmlLocator.role("button", { name: "Got it" }))
          .toExist();
      })
  );

  it.effect(
    "shows only the dismiss action when the work cannot run again",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(RichErrorModalNoDeps, {});
        s.shared(WidgetInstanceKey, yield* share)
          .given({ error: { message: "Unknown" }, canRetry: false })
          .expect(HtmlLocator.role("button", { name: "Try again" }))
          .toBeAbsent();
        // The Modal is a child: its title and message are its props.
        expect(s.root).toMatchObject({
          props: {
            open: true,
            title: "Something went wrong",
            description:
              "We couldn't complete that request. Try again in a moment.",
          },
        });
      })
  );

  it.effect("shows an error's own copy, never the API's reason", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(RichErrorModalNoDeps, {});
      s.shared(WidgetInstanceKey, yield* share).given({
        error: {
          message: "KaminoLendingInsufficientSolForRentError",
          details: { reason: "Insufficient SOL for transaction." },
        },
        canRetry: false,
      });
      expect(s.root).toMatchObject({
        props: {
          title: "Insufficient SOL for account rent",
          description: expect.stringContaining(
            "There is not enough SOL to fund the account rent required by Kamino Lending"
          ),
        },
      });
      expect(JSON.stringify(s.root)).not.toContain(
        "Insufficient SOL for transaction."
      );
    })
  );

  it.effect(
    "interpolates an error's details into its copy, but the reason",
    () =>
      Effect.gen(function* () {
        const base = yield* share;
        const asked: Array<unknown> = [];
        // The instance's copy, recording what the details are given.
        const t = new Proxy(base.translator.t, {
          apply: (target, self, args: Array<unknown>) => {
            if (String(args[0]).endsWith(".details")) asked.push(args[1]);
            return Reflect.apply(target, self, args);
          },
        });
        const s = yield* HtmlScene.make(RichErrorModalNoDeps, {});
        s.shared(WidgetInstanceKey, {
          ...base,
          translator: { ...base.translator, t },
        }).given({
          error: {
            message: "KaminoLendingInsufficientSolForRentError",
            details: {
              amount: "0.005 SOL",
              reason: "Internal provider payload",
            },
          },
          canRetry: false,
        });
        expect(asked).toContainEqual({ amount: "0.005 SOL" });
      })
  );

  it.effect("runs Try again and Got it as Commands", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(RichErrorModalNoDeps, {});
      s.shared(WidgetInstanceKey, yield* share)
        .send({ _tag: "PressedRetry" })
        .expectExact(RetryRichError)
        .resolve(RetryRichError, Component.noop)
        .send({ _tag: "PressedDismiss" })
        .expectExact(DismissRichError)
        .resolve(DismissRichError, Component.noop);
    })
  );
});

layer(RetryRichError.layer.pipe(Layer.provideMerge(RichErrorService.layer)), {
  buildPerTest: true,
})("rich error Commands", (it) => {
  it.effect("Try again closes the error and runs its work again", () =>
    Effect.gen(function* () {
      const richErrors = yield* RichErrorService;
      const runs = yield* SubscriptionRef.make(0);
      yield* richErrors.present(
        { richError: known as RichError },
        SubscriptionRef.update(runs, (count) => count + 1)
      );

      yield* RetryRichError.make().effect;

      assert.isNull(yield* SubscriptionRef.get(richErrors.current));
      assert.strictEqual(yield* SubscriptionRef.get(runs), 1);
    })
  );
});
