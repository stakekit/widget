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
import type { HostInput } from "../../src/services/config/host-configuration.ts";
import { instanceSeed } from "../support/instance-seed.ts";

const ready = (host: HostInput) =>
  Effect.map(instanceSeed(host), (seed): RootState => ({
    _tag: "Ready",
    seed,
    configuration: seed.configuration,
  }));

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

  it.effect("keeps each help request the host makes, the same topic too", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key" }),
      });

      s.send(RootMessage.RequestedHelp({ type: "whatIsStakeKit" }));
      assert.deepStrictEqual(s.model.help, {
        topic: "whatIsStakeKit",
        request: 1,
      });

      s.send(RootMessage.RequestedHelp({ type: "whatIsStakeKit" }));
      assert.deepStrictEqual(s.model.help, {
        topic: "whatIsStakeKit",
        request: 2,
      });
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

  it.effect("shows the widget-unavailable notice without a configuration", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, {
        state: { _tag: "Unavailable", language: undefined },
      });

      s.expect(notice("widget-unavailable")).toExist();
    })
  );

  it.effect("refuses a second widget with its own notice", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Root, { state: { _tag: "Refused" } });

      s.expect(notice("widget-refused")).toExist();
    })
  );
});
