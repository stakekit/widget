import { assert, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";

import {
  closedHelpRequest,
  HelpRequestKey,
} from "../../../src/features/preferences/index.ts";
import { HelpDialog } from "../../../src/features/preferences/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../../src/features/widget-instance/index.ts";
import { GlobalModals } from "../../../src/features/widget-shell/pages.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { instanceSeed } from "../../support/instance-seed.ts";

const share = (
  geoBlock: WidgetInstanceShare["geoBlock"] = false,
  variant: "default" | "utila" = "default"
): Effect.Effect<WidgetInstanceShare> =>
  Effect.map(instanceSeed({ apiKey: "key", variant }), (seed) => ({
    configuration: seed.configuration,
    initParams: seed.initParams,
    translator: standaloneTranslator(),
    geoBlock,
  }));

/** The API is up. */
const shown = { underMaintenance: false };

const california = {
  countryCode: "US",
  regionCode: "US-CA",
  tags: new Set(["Pending Litigation"]),
};

describe("GlobalModals", () => {
  it.effect("opens the help dialog for each request until it is closed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GlobalModals, shown);
      const topic = "getInTouch" as const;
      s.shared(WidgetInstanceKey, yield* share()).shared(HelpRequestKey, {
        topic,
        request: 1,
        open: true,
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

      s.childEmit(HelpDialog, "help-1", { _tag: "Closed" })
        .sent(HelpRequestKey, closedHelpRequest(1))
        .shared(HelpRequestKey, { topic, request: 1, open: false });
      expect(s.root).toMatchObject({
        children: expect.arrayContaining([
          expect.objectContaining({
            key: "help-1",
            props: expect.objectContaining({ open: false }),
          }),
        ]),
      });

      // The host asks again: the dialog opens again under a new key.
      s.shared(HelpRequestKey, { topic, request: 2, open: true });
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
      const s = yield* HtmlScene.make(GlobalModals, shown);
      s.shared(WidgetInstanceKey, yield* share(california)).shared(
        HelpRequestKey,
        { topic: "whatIsStakeKit", request: 1, open: true }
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

  it.effect("shows only help under maintenance, and Got it stays got", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GlobalModals, shown);
      s.shared(WidgetInstanceKey, yield* share(california))
        .shared(HelpRequestKey, {
          topic: "getInTouch",
          request: 1,
          open: true,
        })
        .childEmit(HelpDialog, "geo-block", { _tag: "Closed" });
      const geoBlockClosed = { key: "geo-block", props: { open: false } };
      const helpOpen = { key: "help-1", props: { open: true } };

      s.props({ underMaintenance: true });
      expect(s.root).toMatchObject({ children: [geoBlockClosed, helpOpen] });
      s.props(shown);
      expect(s.root).toMatchObject({
        children: [geoBlockClosed, helpOpen, { key: "rich-error" }],
      });
    })
  );
});

describe("GlobalModals terms of use", () => {
  const keys = (root: unknown) =>
    (root as { children: ReadonlyArray<{ key: string }> }).children.map(
      (child) => child.key
    );

  it.effect(
    "asks a host requiring them until this device acknowledges the terms",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(GlobalModals, shown);
        s.shared(WidgetInstanceKey, yield* share(false, "utila")).shared(
          HelpRequestKey,
          null
        );
        // Nothing asks while the stored answer is read.
        assert.deepStrictEqual(keys(s.root), ["rich-error"]);

        s.subscription("terms-acknowledgement", {
          _tag: "ChangedTerms",
          acknowledged: false,
        });
        // The terms show in place of the rich error dialog.
        assert.deepStrictEqual(keys(s.root), ["terms"]);

        s.subscription("terms-acknowledgement", {
          _tag: "ChangedTerms",
          acknowledged: true,
        });
        assert.deepStrictEqual(keys(s.root), ["rich-error"]);
      })
  );

  it.effect("never asks a host that does not require them", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GlobalModals, shown);
      s.shared(WidgetInstanceKey, yield* share())
        .shared(HelpRequestKey, null)
        .subscription("terms-acknowledgement", {
          _tag: "ChangedTerms",
          acknowledged: false,
        });
      assert.deepStrictEqual(keys(s.root), ["rich-error"]);
    })
  );

  it.effect("asks after the geo-block notice is dismissed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GlobalModals, shown);
      s.shared(WidgetInstanceKey, yield* share(california, "utila"))
        .shared(HelpRequestKey, null)
        .subscription("terms-acknowledgement", {
          _tag: "ChangedTerms",
          acknowledged: false,
        });
      assert.deepStrictEqual(keys(s.root), ["geo-block"]);

      s.childEmit(HelpDialog, "geo-block", { _tag: "Closed" });
      assert.deepStrictEqual(keys(s.root), ["geo-block", "terms"]);
    })
  );
});
