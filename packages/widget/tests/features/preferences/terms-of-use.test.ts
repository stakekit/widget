import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Ref, Schema, Stream } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import {
  HtmlLocator,
  HtmlPlay,
  TestMediaQueries,
} from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { WidgetInstanceState } from "../../../src/app/widget-instance.ts";
import type {
  SKTrackEvent,
  SKTrackEventDetail,
} from "../../../src/domain/tracking/contract.ts";
import {
  ClosedHelpRequest,
  HelpRequest,
  HelpRequestKey,
} from "../../../src/features/preferences/index.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { GlobalModals } from "../../../src/features/widget-shell/pages.ts";
import { WidgetConfigService } from "../../../src/services/config/widget-config.ts";
import { RichErrorService } from "../../../src/services/errors/rich-error-service.ts";
import { GeoBlockService } from "../../../src/services/geoblocking.ts";
import {
  MemoryStorage,
  pageStoreLayer,
} from "../../../src/services/persistence/page-storage.ts";
import { WidgetPersistence } from "../../../src/services/persistence/widget-persistence.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../src/services/translation/widget-translation.ts";
import { instanceSeed } from "../../support/instance-seed.ts";

/** No `openHelp` request, as the root shares before the host asks. */
const NoHelpRequest = Html.component({
  name: "HelpRequest",
  model: Schema.Null,
  message: Schema.Union([ClosedHelpRequest]),
  shares: {
    key: HelpRequestKey,
    schema: HelpRequest,
    value: () => null,
    receives: ["ClosedHelpRequest"],
  },
}).make({ init: () => null, update: ($) => $.model });

const dialog = HtmlLocator.role("dialog", { name: "Terms of use" });
const agree = HtmlLocator.role("checkbox", {
  name: "I have read and agree to the Terms of Use",
});
const accept = HtmlLocator.role("button", { name: "I accept" });

// The documented storage key (spec §2), written out so a rename fails here.
const tosAccepted = "sk-widget@1//tosAccepted";

/**
 * The shell's global modals in a Utila Widget Instance, over persistence in
 * `store` and a tracking sink that records each event's name.
 */
const utilaModals = (
  store: KeyValueStore.KeyValueStore,
  tracked: Ref.Ref<ReadonlyArray<SKTrackEvent>>
) =>
  Effect.gen(function* () {
    const seed = yield* instanceSeed({ apiKey: "key", variant: "utila" });
    const translator = standaloneTranslator();
    const Shell = Component.provide(
      Component.provide(GlobalModals, [
        {
          provider: WidgetInstanceState,
          props: () => ({ seed, translator }),
        },
        { provider: NoHelpRequest, props: () => ({}) },
      ]),
      Layer.mergeAll(
        Layer.succeed(WidgetConfigService, seed.service),
        Layer.succeed(
          WidgetTranslation,
          WidgetTranslation.of({ translators: Stream.make(translator) })
        ),
        GeoBlockService.layer,
        RichErrorService.layer,
        Layer.effect(WidgetPersistence, WidgetPersistence.make).pipe(
          Layer.provide(Layer.succeed(KeyValueStore.KeyValueStore, store))
        ),
        TrackEvent.toLayer(
          Effect.succeed(({ detail }: { detail: SKTrackEventDetail }) =>
            Ref.update(tracked, (events) => [...events, detail.event])
          )
        )
      )
    );
    return yield* HtmlPlay.make(Shell, { underMaintenance: false });
  });

const environment = Layer.mergeAll(
  KeyValueStore.layerMemory,
  TestMediaQueries.layer
).pipe(Layer.provideMerge(TestHost.layer()));

describe("Terms of use", () => {
  it.effect(
    "asks once per device: accepting after agreeing stores the acknowledgement",
    () =>
      Effect.gen(function* () {
        const store = yield* KeyValueStore.KeyValueStore;
        const tracked = yield* Ref.make<ReadonlyArray<SKTrackEvent>>([]);
        const play = yield* utilaModals(store, tracked);

        yield* play.expect(dialog).toExist();
        yield* play.expect(accept).toBeDisabled();

        yield* play.click(agree);
        yield* play.expect(agree).toBeChecked();
        yield* play.expect(accept).toBeDisabled(false);
        yield* play.click(accept);

        yield* play.expect(dialog).toBeAbsent();
        assert.strictEqual(yield* store.get(tosAccepted), "true");
        assert.deepStrictEqual(yield* Ref.get(tracked), [
          "Terms modal opened",
          "Terms modal accepted",
        ]);

        // Mounted again on this device, nothing asks.
        const again = yield* utilaModals(store, tracked);
        yield* again.expect(dialog).toBeAbsent();
      }).pipe(Effect.provide(environment))
  );

  it.effect("closing the terms acknowledges them too, as before", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      const tracked = yield* Ref.make<ReadonlyArray<SKTrackEvent>>([]);
      const play = yield* utilaModals(store, tracked);

      yield* play.click(HtmlLocator.role("button", { name: "Close" }));

      yield* play.expect(dialog).toBeAbsent();
      assert.strictEqual(yield* store.get(tosAccepted), "true");
      assert.deepStrictEqual(yield* Ref.get(tracked), [
        "Terms modal opened",
        "Terms modal declined",
      ]);
    }).pipe(Effect.provide(environment))
  );

  it.effect("asks nothing while the stored answer cannot be read", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set(tosAccepted, JSON.stringify("not-a-boolean"));
      const play = yield* utilaModals(
        store,
        yield* Ref.make<ReadonlyArray<SKTrackEvent>>([])
      );

      yield* play.expect(dialog).toBeAbsent();
    }).pipe(Effect.provide(environment))
  );

  it.effect(
    "accepts for this page when the acknowledgement cannot be stored, and asks again after a reload",
    () =>
      Effect.gen(function* () {
        // Storage that reads but refuses writes, as with a full quota.
        const full: Storage = {
          length: 0,
          clear: () => undefined,
          getItem: () => null,
          key: () => null,
          removeItem: () => undefined,
          setItem: () => {
            throw new DOMException("", "QuotaExceededError");
          },
        };
        /** Mounts the modals on a page, whose memory lasts until it reloads. */
        const mountOn = Effect.fnUntraced(function* (memory: Storage) {
          const store = yield* KeyValueStore.KeyValueStore.pipe(
            Effect.provide(pageStoreLayer(() => full, memory))
          );
          return yield* utilaModals(
            store,
            yield* Ref.make<ReadonlyArray<SKTrackEvent>>([])
          );
        });
        const page = new MemoryStorage();
        const play = yield* mountOn(page);
        yield* play.click(agree);
        yield* play.click(accept);
        yield* play.expect(dialog).toBeAbsent();

        const again = yield* mountOn(page);
        yield* again.expect(dialog).toBeAbsent();

        const reloaded = yield* mountOn(new MemoryStorage());
        yield* reloaded.expect(dialog).toExist();
      }).pipe(Effect.provide(environment))
  );
});
