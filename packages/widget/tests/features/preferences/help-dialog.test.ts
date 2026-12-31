import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import {
  HelpDialog,
  helpTitles,
} from "../../../src/features/preferences/views.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../../src/features/widget-instance/index.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { instanceSeed } from "../../support/instance-seed.ts";

const translator = standaloneTranslator();

const share: Effect.Effect<WidgetInstanceShare> = Effect.map(
  instanceSeed({ apiKey: "key" }),
  (seed) => ({
    configuration: seed.configuration,
    initParams: seed.initParams,
    translator,
    geoBlock: false,
  })
);

const geoBlock = (
  tags: ReadonlyArray<string>,
  countryCode: string | null = "US"
) =>
  ({
    _tag: "GeoBlock",
    geoBlock: { countryCode, regionCode: "US-CA", tags },
  }) as const;

describe("helpTitles", () => {
  it("names each help topic", () => {
    assert.strictEqual(
      helpTitles(translator, { _tag: "Help", topic: "getInTouch" }, null).title,
      "Need help?"
    );
    assert.strictEqual(
      helpTitles(translator, { _tag: "Help", topic: "whatIsStakeKit" }, null)
        .title,
      "What is Yield.xyz?"
    );
  });

  it("names the blocked country, or the region under litigation once known", () => {
    assert.deepStrictEqual(
      helpTitles(translator, geoBlock(["OFAC", "OFSI"], "CU"), null),
      {
        title: "Not available in Cuba",
        trackedTitle: "Not available in your region",
      }
    );
    assert.strictEqual(
      helpTitles(translator, geoBlock(["Pending Litigation"]), null).title,
      "Not available in your region"
    );
    assert.strictEqual(
      helpTitles(translator, geoBlock(["Pending Litigation"]), "California")
        .title,
      "Not available in California"
    );
  });
});

describe("HelpDialog", () => {
  it.effect.each([
    { countryCode: null, tags: [] },
    { countryCode: "", tags: ["OFAC"] },
    // Cloudflare's code for Tor, which names no country.
    { countryCode: "T1", tags: ["Crypto Ban"] },
    { countryCode: "US", tags: ["Pending Litigation"] },
  ])(
    "names no place for a geo block of $countryCode with $tags whose place is unknown",
    ({ countryCode, tags }) =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(HelpDialog, {
          open: true,
          content: geoBlock(tags, countryCode),
          trackedTitle: "Not available in your region",
        });
        s.shared(WidgetInstanceKey, yield* share)
          .resolve(TrackEvent, Component.noop)
          .expect(Locator.text("This feature is not available in your region."))
          .toExist();
        assert.strictEqual(
          helpTitles(translator, geoBlock(tags, countryCode), null).title,
          "Not available in your region"
        );
      })
  );

  it.effect("records Help modal opened as it opens, and asks to close", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(HelpDialog, {
        open: true,
        content: { _tag: "Help", topic: "getInTouch" },
        trackedTitle: "Need help?",
      });
      s.shared(WidgetInstanceKey, yield* share);

      s.expectExact(TrackEvent).resolve(TrackEvent, Component.noop);
      assert.deepStrictEqual(s.pending, []);

      s.send({ _tag: "RequestedClose" });
      s.emitted({ _tag: "Closed" });
    })
  );

  it.effect("records nothing mounted closed", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(HelpDialog, {
        open: false,
        content: { _tag: "Help", topic: "getInTouch" },
        trackedTitle: "Need help?",
      });
      s.shared(WidgetInstanceKey, yield* share).expectNone();
    })
  );

  it.effect("records Help modal opened once it opens after its mount", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(HelpDialog, {
        open: false,
        content: geoBlock(["OFAC"], "CU"),
        trackedTitle: "Not available in your region",
      });
      s.shared(WidgetInstanceKey, yield* share).expectNone();

      s.props((props) => ({ ...props, open: true }))
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
      s.props((props) => ({ ...props, open: false })).expectNone();
    })
  );

  it.effect("looks up the region a geo block under litigation names", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(HelpDialog, {
        open: true,
        content: geoBlock(["Pending Litigation"]),
        trackedTitle: "Not available in your region",
      });
      s.shared(WidgetInstanceKey, yield* share)
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
      assert.deepStrictEqual(s.subscriptions, ['region-name:"US-CA"']);

      s.send({ _tag: "ResolvedRegion", name: "California" });
      assert.strictEqual(s.model.regionName, "California");
    })
  );
});
