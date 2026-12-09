import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";

import { HelpRequestKey } from "../../../src/features/preferences/index.ts";
import { HelpDialog } from "../../../src/features/preferences/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../../src/features/widget-instance/index.ts";
import { GlobalModals } from "../../../src/features/widget-shell/pages.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { instanceSeed } from "../../support/instance-seed.ts";

const share = (
  geoBlock: WidgetInstanceShare["geoBlock"] = false
): Effect.Effect<WidgetInstanceShare> =>
  Effect.map(instanceSeed({ apiKey: "key" }), (seed) => ({
    configuration: seed.configuration,
    initParams: seed.initParams,
    translator: standaloneTranslator(),
    geoBlock,
  }));

const california = {
  countryCode: "US",
  regionCode: "US-CA",
  tags: new Set(["Pending Litigation"]),
};

describe("GlobalModals", () => {
  it.effect("opens the help dialog for each request until it is closed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GlobalModals, {});
      s.shared(WidgetInstanceKey, yield* share()).shared(HelpRequestKey, {
        topic: "getInTouch",
        request: 1,
      });
      expect(s.root).toMatchObject({
        children: expect.arrayContaining([
          expect.objectContaining({
            key: "help-1",
            props: expect.objectContaining({
              open: true,
              content: { _tag: "Help", topic: "getInTouch" },
              trackedTitle: "Need help?",
            }),
          }),
        ]),
      });

      s.childEmit(HelpDialog, "help-1", { _tag: "Closed" });
      expect(s.root).toMatchObject({
        children: expect.arrayContaining([
          expect.objectContaining({
            key: "help-1",
            props: expect.objectContaining({ open: false }),
          }),
        ]),
      });

      // The host asks again: the dialog opens again under a new key.
      s.shared(HelpRequestKey, { topic: "getInTouch", request: 2 });
      expect(s.root).toMatchObject({
        children: expect.arrayContaining([
          expect.objectContaining({
            key: "help-2",
            props: expect.objectContaining({ open: true }),
          }),
        ]),
      });
    })
  );

  it.effect("shows the geo-block notice over the rest until Got it", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GlobalModals, {});
      s.shared(WidgetInstanceKey, yield* share(california)).shared(
        HelpRequestKey,
        { topic: "whatIsStakeKit", request: 1 }
      );
      expect(s.root).toMatchObject({
        children: [
          expect.objectContaining({
            key: "geo-block",
            props: expect.objectContaining({
              open: true,
              content: {
                _tag: "GeoBlock",
                geoBlock: {
                  countryCode: "US",
                  regionCode: "US-CA",
                  tags: ["Pending Litigation"],
                },
              },
              trackedTitle: "Not available in your region",
            }),
          }),
        ],
      });

      s.childEmit(HelpDialog, "geo-block", { _tag: "Closed" });
      expect(s.root).toMatchObject({
        children: expect.arrayContaining([
          expect.objectContaining({
            key: "geo-block",
            props: expect.objectContaining({ open: false }),
          }),
          expect.objectContaining({ key: "help-1" }),
          expect.objectContaining({ key: "rich-error" }),
        ]),
      });
    })
  );
});
