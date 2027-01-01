import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import type { HostEventDetails } from "../../../src/domain/host-events/contract.ts";
import { HostEvents } from "../../../src/services/host-events/host-events.ts";

const details: HostEventDetails = {
  "yield-track": {
    event: "Help modal opened",
    properties: { modal: "Get in touch" },
  },
  "yield-page-view": {
    page: "Position details",
    properties: { yield: "Ethereum" },
  },
  "yield-mount-animation-complete": null,
  "yield-chain-state": { selectedChainId: 1, chainIds: [1, 10] },
  "yield-config-error": {
    issues: [{ path: "layout", message: "invalid value" }],
  },
  "yield-done": { yieldId: "ethereum-eth-lido-staking" },
  "yield-config-warning": { path: "apiKey", message: "is read at mount" },
  "yield-external-request-untracked": {
    externalId: "workspace:request-28",
    transactionId: "tx-1",
    status: 412,
  },
  "yield-error": { message: "failed" },
};

describe("HostEvents", () => {
  it.effect(
    "dispatches each host event so a page listener above a shadow root hears it",
    () => {
      // The target sits in a shadow root, as the widget's own nodes do.
      const host = document.body.appendChild(document.createElement("div"));
      const target = host
        .attachShadow({ mode: "open" })
        .appendChild(document.createElement("div"));
      const received: Array<{ type: string; detail: unknown }> = [];
      for (const type of Object.keys(details)) {
        document.body.addEventListener(type, (event) => {
          if (event instanceof CustomEvent)
            received.push({ type, detail: event.detail });
        });
      }

      return Effect.gen(function* () {
        const events = yield* HostEvents;
        yield* events.dispatch("yield-track", details["yield-track"]);
        yield* events.dispatch("yield-page-view", details["yield-page-view"]);
        yield* events.dispatch("yield-mount-animation-complete", null);
        yield* events.dispatch(
          "yield-chain-state",
          details["yield-chain-state"]
        );
        yield* events.dispatch(
          "yield-config-error",
          details["yield-config-error"]
        );
        yield* events.dispatch("yield-done", details["yield-done"]);
        yield* events.dispatch(
          "yield-config-warning",
          details["yield-config-warning"]
        );
        yield* events.dispatch(
          "yield-external-request-untracked",
          details["yield-external-request-untracked"]
        );
        yield* events.dispatch("yield-error", details["yield-error"]);

        expect(received).toEqual(
          Object.entries(details).map(([type, detail]) => ({ type, detail }))
        );
      }).pipe(Effect.provide(HostEvents.layer(target)));
    }
  );

  it.effect("lets a host prevent only what follows yield-done", () => {
    const target = new EventTarget();
    for (const type of Object.keys(details)) {
      target.addEventListener(type, (event) => event.preventDefault());
    }

    return Effect.gen(function* () {
      const events = yield* HostEvents;
      expect(yield* events.dispatch("yield-done", details["yield-done"])).toBe(
        false
      );
      expect(
        yield* events.dispatch("yield-track", details["yield-track"])
      ).toBe(true);
    }).pipe(Effect.provide(HostEvents.layer(target)));
  });
});
