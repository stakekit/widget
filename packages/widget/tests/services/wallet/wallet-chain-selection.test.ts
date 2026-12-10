import { expect, it } from "@effect/vitest";
import { mock } from "@wagmi/connectors";
import { createConfig, http } from "@wagmi/core";
import {
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Schema,
  Stream,
} from "effect";
import { avalanche, mainnet } from "viem/chains";

import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletChainSelection } from "../../../src/services/wallet/wallet-chain-selection.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import {
  disconnectedLedgerConnectorState,
  type WalletState,
} from "../../../src/services/wallet/wallet-state.ts";
import { makeTestWallet } from "../../support/services/wallet-service.ts";

const rawAddress = "0x1111111111111111111111111111111111111111";
const firstAddress = Schema.decodeSync(WalletAddress)(rawAddress);
const secondAddress = Schema.decodeSync(WalletAddress)(
  "0x2222222222222222222222222222222222222222"
);
const config = createConfig({
  chains: [mainnet, avalanche],
  connectors: [mock({ accounts: [rawAddress] })],
  transports: { [mainnet.id]: http(), [avalanche.id]: http() },
  storage: null,
  multiInjectedProviderDiscovery: false,
});
const stateFor = (address: WalletAddress): WalletState => ({
  connection: {
    status: "connected",
    address,
    additionalAddresses: null,
    chain: mainnet,
    connector: config.connectors[0]!,
    connectorChains: [mainnet, avalanche],
    network: "ethereum",
    isLedgerLive: false,
    isLedgerLiveAccountPlaceholder: false,
    ledgerAccounts: [],
  },
  ledger: disconnectedLedgerConnectorState,
});

it.effect(
  "does not close a replacement account's network dialog after a stale switch",
  () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const wallet = yield* makeTestWallet({
        initialState: stateFor(firstAddress),
        switchChain: () =>
          Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.as({ id: avalanche.id })
          ),
      });
      const layer = WalletChainSelection.layer.pipe(
        Layer.provideMerge(Layer.mergeAll(wallet.layer, WalletModal.layer))
      );
      yield* Effect.gen(function* () {
        const chainSelection = yield* WalletChainSelection;
        const modal = yield* WalletModal;
        yield* modal.chainOpen.set(true);
        const pending = yield* Effect.forkChild(
          chainSelection.select({
            chain: avalanche,
            addLedgerAccount: false,
          })
        );
        yield* Deferred.await(started);
        yield* wallet.setState(stateFor(secondAddress));
        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(pending);
        expect(yield* modal.chainOpen.current).toBe(true);
      }).pipe(Effect.provide(layer));
    })
);

it.effect(
  "interrupts a network switch when its dialog closes and keeps the reopened dialog open",
  () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const continued = { value: false };
      const wallet = yield* makeTestWallet({
        initialState: stateFor(firstAddress),
        switchChain: () =>
          Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.andThen(
              Effect.sync(() => {
                continued.value = true;
              })
            ),
            Effect.as({ id: avalanche.id })
          ),
      });
      const layer = WalletChainSelection.layer.pipe(
        Layer.provideMerge(Layer.mergeAll(wallet.layer, WalletModal.layer))
      );
      yield* Effect.gen(function* () {
        const chainSelection = yield* WalletChainSelection;
        const modal = yield* WalletModal;
        yield* modal.chainOpen.set(true);
        const pending = yield* Effect.forkChild(
          chainSelection.select({
            chain: avalanche,
            addLedgerAccount: false,
          })
        );
        yield* Deferred.await(started);
        expect(yield* Stream.runHead(chainSelection.selection)).toEqual(
          Option.some({ pendingChainId: avalanche.id })
        );

        yield* modal.chainOpen.set(false);
        expect(yield* Stream.runHead(chainSelection.selection)).toEqual(
          Option.some({})
        );
        yield* modal.chainOpen.set(true);
        yield* Deferred.succeed(release, undefined);
        expect(Exit.hasInterrupts(yield* Fiber.await(pending))).toBe(true);
        expect(continued.value).toBe(false);
        expect(yield* modal.chainOpen.current).toBe(true);
      }).pipe(Effect.provide(layer));
    })
);

it.effect(
  "reports a scoped selection's pending switch and clears it when its owner closes",
  () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const wallet = yield* makeTestWallet({
        initialState: stateFor(firstAddress),
        switchChain: () =>
          Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Effect.never)
          ),
      });
      const layer = WalletChainSelection.layer.pipe(
        Layer.provideMerge(Layer.mergeAll(wallet.layer, WalletModal.layer))
      );
      yield* Effect.gen(function* () {
        const chainSelection = yield* WalletChainSelection;
        const owner = yield* Effect.forkChild(
          Effect.scoped(
            Effect.gen(function* () {
              const handle = yield* chainSelection.openScoped;
              yield* handle.select({
                chain: avalanche,
                addLedgerAccount: false,
              });
            })
          )
        );
        yield* Deferred.await(started);
        expect(yield* Stream.runHead(chainSelection.selection)).toEqual(
          Option.some({ pendingChainId: avalanche.id })
        );

        yield* Fiber.interrupt(owner);
        expect(yield* Stream.runHead(chainSelection.selection)).toEqual(
          Option.some({})
        );
      }).pipe(Effect.provide(layer));
    })
);
