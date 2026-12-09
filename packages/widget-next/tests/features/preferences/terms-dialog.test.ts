import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";

import {
  AcknowledgeTerms,
  TermsDialog,
} from "../../../src/features/preferences/views.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../../src/features/widget-instance/index.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { instanceSeed } from "../../support/instance-seed.ts";

const share: Effect.Effect<WidgetInstanceShare> = Effect.map(
  instanceSeed({ apiKey: "key", variant: "utila" }),
  (seed) => ({
    configuration: seed.configuration,
    initParams: seed.initParams,
    translator: standaloneTranslator(),
    geoBlock: false,
  })
);

const tracked = (
  event: "termsModalOpened" | "termsModalAccepted" | "termsModalDeclined"
) => TrackEvent.make({ event, properties: undefined });

/** The dialog as it opens: "Terms modal opened" recorded. */
const opened = Effect.gen(function* () {
  const s = yield* Story.make(TermsDialog, {});
  s.shared(WidgetInstanceKey, yield* share)
    .expectExact(tracked("termsModalOpened"))
    .resolve(TrackEvent, Component.noop);
  assert.deepStrictEqual(s.pending, []);
  return s;
});

describe("TermsDialog", () => {
  it.effect(
    "accepts only once the user agrees, recording it and acknowledging",
    () =>
      Effect.gen(function* () {
        const s = yield* opened;
        assert.isFalse(s.model.agreed);

        s.send({ _tag: "PressedAccept" }).expectNone();

        s.send({ _tag: "ToggledAgreement", agreed: true });
        assert.isTrue(s.model.agreed);
        s.send({ _tag: "PressedAccept" })
          .expectExact(tracked("termsModalAccepted"), AcknowledgeTerms.make())
          .resolve(TrackEvent, Component.noop)
          .resolve(AcknowledgeTerms, Component.noop);
        assert.deepStrictEqual(s.pending, []);
      })
  );

  it.effect("acknowledges the terms when the user closes it", () =>
    Effect.gen(function* () {
      const s = yield* opened;

      s.send({ _tag: "RequestedClose" })
        .expectExact(tracked("termsModalDeclined"), AcknowledgeTerms.make())
        .resolve(TrackEvent, Component.noop)
        .resolve(AcknowledgeTerms, Component.noop);
      assert.deepStrictEqual(s.pending, []);
    })
  );
});
