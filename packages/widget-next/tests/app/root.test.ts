import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";

import {
  Root,
  RootEvents,
  RootMessage,
  type RootState,
} from "../../src/app/root.ts";
import { checkHostConfiguration } from "../../src/services/config/host-configuration.ts";

const ready = (
  host: Parameters<typeof checkHostConfiguration>[0]
): RootState => {
  const check = checkHostConfiguration(host, undefined);
  if (check._tag !== "Accepted") throw new Error("expected Accepted");
  return { _tag: "Ready", configuration: check.configuration };
};

const externalProviders = {
  type: "generic",
  currentAddress: "0x0000000000000000000000000000000000000001",
  currentChain: 1,
  supportedChainIds: [1, 10],
  provider: {},
};

describe("Root", () => {
  it.effect("switches to a chain the wallet can switch to and reports it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, {
        state: ready({ apiKey: "key", externalProviders }),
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
        state: ready({ apiKey: "key", externalProviders }),
      });

      s.send(RootMessage.SwitchedChain({ chainId: 42161 }));

      assert.isNull(s.model.selectedChainId);
    })
  );

  it.effect("keeps the help topic the host asked for", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Root, { state: ready({ apiKey: "key" }) });

      s.send(RootMessage.RequestedHelp({ type: "whatIsStakeKit" }));

      assert.strictEqual(s.model.help, "whatIsStakeKit");
    })
  );
});
