import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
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

const externalProviders = {
  type: "generic",
  currentAddress: "0x0000000000000000000000000000000000000001",
  currentChain: 1,
  supportedChainIds: [1, 10],
  provider: {},
};

const notice = (testId: string) => Locator.testId(testId);

describe("Root", () => {
  it.effect("switches to a chain the wallet can switch to and reports it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key", externalProviders }),
      });

      s.send(RootMessage.SwitchedChain({ chainId: 10 }));

      assert.strictEqual(s.model.selectedChainId, 10);
      s.emitted(
        RootEvents.ChangedChainState({ selectedChainId: 10, chainIds: [1, 10] })
      );
    })
  );

  it.effect("ignores a chain the wallet cannot switch to", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: yield* ready({ apiKey: "key", externalProviders }),
      });

      s.send(RootMessage.SwitchedChain({ chainId: 42161 }));

      assert.isNull(s.model.selectedChainId);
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
