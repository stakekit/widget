import { assert, describe, it } from "@effect/vitest";
import { Cause, Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import {
  Root,
  RootEvents,
  RootMessage,
  type RootState,
} from "../../src/app/root.ts";
import {
  InstanceEvents,
  WidgetInstance,
} from "../../src/app/widget-instance.ts";
import {
  type HostInput,
  rejectedPresentation,
} from "../../src/services/config/host-configuration.ts";
import { instanceSeed } from "../support/instance-seed.ts";

const ready = (host: HostInput) =>
  Effect.map(instanceSeed(host), (seed): RootState => ({
    _tag: "Ready",
    seed,
    configuration: seed.configuration,
  }));

/** The root's state once `host`, still without an API key, was rejected. */
const unavailable = (host: HostInput): RootState => ({
  _tag: "Unavailable",
  presentation: rejectedPresentation(host),
});

const chainState = { selectedChainId: 1, chainIds: [1, 10] };

const notice = (testId: string) => Locator.testId(testId);

describe("Root", () => {
  it.effect("reports the wallet's chain state to the host", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.send(RootMessage.ChangedChainState({ chainState }));

      s.emitted(RootEvents.ChangedChainState(chainState));
    })
  );

  it.effect("keeps the last chain state when the wallet leaves", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.send(RootMessage.ChangedChainState({ chainState }))
        .emitted(RootEvents.ChangedChainState(chainState))
        .send(RootMessage.ChangedChainState({ chainState: null }));

      assert.isNull(s.model.chainState);
    })
  );

  it.effect("asks the wallet to switch to a chain it can switch to", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.send(RootMessage.ChangedChainState({ chainState }))
        .emitted(RootEvents.ChangedChainState(chainState))
        .send(RootMessage.SwitchedChain({ chainId: 10 }))
        .send(RootMessage.SwitchedChain({ chainId: 10 }));

      // Numbered: the wallet scope runs a repeated request again.
      assert.deepStrictEqual(s.model.switchRequest, { id: 2, chainId: 10 });
    })
  );

  it.effect("ignores a chain the wallet cannot switch to", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.send(RootMessage.SwitchedChain({ chainId: 10 }))
        .send(RootMessage.ChangedChainState({ chainState }))
        .emitted(RootEvents.ChangedChainState(chainState))
        .send(RootMessage.SwitchedChain({ chainId: 42161 }));

      assert.isNull(s.model.switchRequest);
    })
  );

  it.effect("keeps each help request the host makes until it is closed", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });
      const topic = "whatIsStakeKit" as const;

      s.send(RootMessage.RequestedHelp({ type: topic }));
      assert.deepStrictEqual(s.model.help, { topic, request: 1, open: true });

      s.send(RootMessage.ClosedHelp({ request: 1 }));
      assert.deepStrictEqual(s.model.help, { topic, request: 1, open: false });

      s.send(RootMessage.RequestedHelp({ type: topic }));
      assert.deepStrictEqual(s.model.help, { topic, request: 2, open: true });

      // The first request's dialog closing late leaves the second open.
      s.send(RootMessage.ClosedHelp({ request: 1 }));
      assert.deepStrictEqual(s.model.help, { topic, request: 2, open: true });
    })
  );

  it.effect("opens help itself once the Widget Instance is lost", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });
      const request = RootMessage.RequestedHelp({ type: "getInTouch" });

      // The instance's own dialog records it.
      s.send(request).expectNone();

      s.send(RootMessage.LostInstance())
        .emitted(
          RootEvents.Failed({ message: "The widget failed unexpectedly" })
        )
        .send(request)
        .emitted(RootEvents.OpenedHelp({ modal: "Need help?" }));
    })
  );

  it.effect("reports the mount animation its owner finished", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.send(RootMessage.MountAnimationComplete());

      s.emitted(RootEvents.CompletedMountAnimation());
    })
  );

  it.effect("reports a failed Widget Instance to the host", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.send(
        RootMessage.FailedInstance({ message: "The wallets could not start" })
      );

      s.emitted(RootEvents.Failed({ message: "The wallets could not start" }));
    })
  );
});

describe("Root view", () => {
  it.effect("shows the Widget Instance and relays its failure", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.expect(notice("widget-unavailable"))
        .toBeAbsent()
        .childEmit(
          WidgetInstance,
          "instance",
          InstanceEvents.Failed({ message: "The wallets could not start" })
        );

      s.emitted(RootEvents.Failed({ message: "The wallets could not start" }));
    })
  );

  it.effect("themes the Layout shown, not the one the host asked for", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const { configuration } = yield* instanceSeed({
        apiKey: "key",
        layout: "dashboard",
      });
      const s = yield* HtmlScene.make(Root, {
        state: { _tag: "Ready", seed, configuration },
      });
      const indicator = (value: "pill" | "underline") =>
        Locator.attr("data-sk-tabs-indicator", value);

      s.expect(indicator("underline"))
        .toExist()
        .childEmit(
          WidgetInstance,
          "instance",
          InstanceEvents.ChangedLayout({ layout: "Dashboard" })
        )
        .expect(indicator("pill"))
        .toExist();
    })
  );

  it.effect("shows nothing while the Widget Instance's services build", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.childPending(WidgetInstance, "instance")
        .expect(notice("widget-unavailable"))
        .toBeAbsent();
    })
  );

  it.effect("shows the widget-unavailable notice once they fail", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.childFailure(WidgetInstance, "instance", Cause.die("no services"))
        .emitted(
          RootEvents.Failed({ message: "The widget failed unexpectedly" })
        )
        .expect(notice("widget-unavailable"))
        .toExist();
    })
  );

  it.effect("shows the widget-unavailable notice in the host's Layout", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, {
        // An invalid field leaves the others as the host asked.
        state: unavailable({ language: "de", layout: "dashboard" }),
      });

      s.expect(notice("widget-unavailable"))
        .toExist()
        .expect(Locator.attr("data-layout", "Dashboard"))
        .toExist()
        .expect(Locator.attr("data-sk-tabs-indicator", "pill"))
        .toExist()
        .expect(Locator.attr("lang", "de"))
        .toBeAbsent();
    })
  );

  it.effect("writes the notice in the host's language, as it changes", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, {
        state: unavailable({ language: "fr" }),
      });
      s.expect(notice("widget-unavailable"))
        .toHaveText(/Une erreur s'est produite/)
        .expect(Locator.attr("lang", "fr"))
        .toExist();

      s.props({ state: unavailable({ language: "en" }) })
        .expect(notice("widget-unavailable"))
        .toHaveText(/Something went wrong/)
        .expect(Locator.attr("lang", "en"))
        .toExist();
    })
  );

  it.effect("writes a failed instance's notice in the host's language", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, {
        state: yield* ready({ apiKey: "key", language: "fr" }),
      });
      s.childFailure(WidgetInstance, "instance", Cause.die("no services"))
        .emitted(
          RootEvents.Failed({ message: "The widget failed unexpectedly" })
        )
        .expect(notice("widget-unavailable"))
        .toHaveText(/Une erreur s'est produite/);
    })
  );

  it.effect("refuses a second widget with its own notice", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, { state: { _tag: "Refused" } });

      s.expect(notice("widget-refused")).toExist();
    })
  );
});
