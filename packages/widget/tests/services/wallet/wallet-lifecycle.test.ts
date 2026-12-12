import { describe, expect, it, vi } from "@effect/vitest";
import type { Connector } from "@wagmi/core";
import { Effect, Layer, Schema } from "effect";
import { mainnet } from "viem/chains";

import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { TrackingService } from "../../../src/services/tracking/tracking-service.ts";
import { makeWalletLifecyclePolicy } from "../../../src/services/wallet/internal/runtime/lifecycle.ts";
import type { NormalizedWalletState } from "../../../src/services/wallet/wallet-state.ts";
import { disconnectedNormalizedWalletState } from "../../../src/services/wallet/wallet-state.ts";

const firstAddress = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);
const secondAddress = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000002"
);
const connector = {
  id: "test",
  name: "Test",
  type: "test",
  uid: "test-uid",
} as unknown as Connector;

const connected = (
  address: WalletAddress = firstAddress
): Extract<NormalizedWalletState, { readonly status: "connected" }> => ({
  additionalAddresses: null,
  address,
  chain: mainnet,
  connector,
  connectorChains: [mainnet],
  isLedgerLive: false,
  isLedgerLiveAccountPlaceholder: false,
  ledgerAccounts: [],
  network: "ethereum" as const,
  status: "connected" as const,
});

const unsupported: NormalizedWalletState = {
  ...disconnectedNormalizedWalletState,
  address: firstAddress,
  chain: mainnet,
  connector,
  connectorChains: [mainnet],
  status: "unsupported" as const,
};

const makePolicy = (trackEvent: TrackingService["Service"]["trackEvent"]) =>
  makeWalletLifecyclePolicy.pipe(
    Effect.provide(
      Layer.succeed(
        TrackingService,
        TrackingService.of({ trackEvent } as TrackingService["Service"])
      )
    )
  );

describe("Wallet lifecycle policy", () => {
  it.effect("tracks each connected wallet identity once", () =>
    Effect.gen(function* () {
      const trackEvent = vi.fn(() => Effect.void);
      const disconnect = vi.fn(() => Effect.void);

      yield* Effect.gen(function* () {
        const policy = yield* makePolicy(trackEvent as never);
        yield* policy.transition({
          actions: { disconnect },
          state: connected(),
        });
        yield* policy.transition({
          actions: { disconnect },
          state: connected(),
        });
        yield* policy.transition({
          actions: { disconnect },
          state: connected(secondAddress),
        });
      });

      expect(trackEvent).toHaveBeenCalledTimes(2);
      expect(trackEvent).toHaveBeenLastCalledWith({
        event: "Connected wallet",
        properties: { address: secondAddress, network: "ethereum" },
      });
      expect(disconnect).not.toHaveBeenCalled();
    })
  );

  it.effect(
    "preserves the tracked identity through a connecting transition",
    () =>
      Effect.gen(function* () {
        const trackEvent = vi.fn(() => Effect.void);
        const disconnect = vi.fn(() => Effect.void);

        yield* Effect.gen(function* () {
          const policy = yield* makePolicy(trackEvent as never);
          yield* policy.transition({
            actions: { disconnect },
            state: connected(),
          });
          yield* policy.transition({
            actions: { disconnect },
            state: {
              ...disconnectedNormalizedWalletState,
              connectorChains: [mainnet],
              status: "connecting",
            },
          });
          yield* policy.transition({
            actions: { disconnect },
            state: connected(),
          });
        });

        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(disconnect).not.toHaveBeenCalled();
      })
  );

  it.effect("disconnects an unsupported identity once until state resets", () =>
    Effect.gen(function* () {
      const disconnect = vi.fn(() => Effect.void);

      yield* Effect.gen(function* () {
        const policy = yield* makePolicy(() => Effect.void);
        yield* policy.transition({
          actions: { disconnect },
          state: unsupported,
        });
        yield* policy.transition({
          actions: { disconnect },
          state: unsupported,
        });
        yield* policy.transition({
          actions: { disconnect },
          state: disconnectedNormalizedWalletState,
        });
        yield* policy.transition({
          actions: { disconnect },
          state: unsupported,
        });
      });

      expect(disconnect).toHaveBeenCalledTimes(2);
      expect(disconnect).toHaveBeenCalledWith({ connector });
    })
  );

  it.effect(
    "does not disconnect an unsupported external wallet and trigger reconnection",
    () =>
      Effect.gen(function* () {
        const disconnect = vi.fn(() => Effect.void);
        const externalConnector = {
          ...connector,
          id: "externalProviderConnector",
        };
        const supportedState = {
          ...connected(),
          connector: externalConnector,
        };
        const unsupportedState = {
          ...unsupported,
          connector: externalConnector,
        };
        const policy = yield* makePolicy(() => Effect.void);

        for (const state of [
          supportedState,
          unsupportedState,
          unsupportedState,
          supportedState,
          unsupportedState,
        ]) {
          yield* policy.transition({ actions: { disconnect }, state });
        }

        expect(disconnect).not.toHaveBeenCalled();
      })
  );

  it.effect("localizes tracking and disconnect failures", () =>
    Effect.gen(function* () {
      expect(
        yield* Effect.gen(function* () {
          const policy = yield* makePolicy(() => Effect.die("tracking failed"));
          yield* policy.transition({
            actions: { disconnect: () => Effect.die("disconnect failed") },
            state: connected(),
          });
          yield* policy.transition({
            actions: { disconnect: () => Effect.die("disconnect failed") },
            state: unsupported,
          });
        })
      ).toBeUndefined();
    })
  );
});
