import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Layer, Option, Stream } from "effect";
import { avalanche, mainnet } from "viem/chains";

import { WalletChainSelection } from "../../../src/services/wallet/wallet-chain-selection.ts";
import { WalletSwitchError } from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { disconnectedLedgerConnectorState } from "../../../src/services/wallet/wallet-state.ts";
import { makeTestWallet } from "../../support/services/wallet-service.ts";
import { connectedWallet } from "../../support/wallet.ts";

const initialState = {
  connection: connectedWallet({ connectorChains: [mainnet, avalanche] }),
  ledger: disconnectedLedgerConnectorState,
};

it.effect(
  "interrupts a network switch when its dialog closes and keeps the reopened dialog open",
  () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const continued = { value: false };
      const wallet = yield* makeTestWallet({
        initialState,
        selectNetwork: () =>
          Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.andThen(
              Effect.sync(() => {
                continued.value = true;
              })
            ),
            Effect.as(true)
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
          chainSelection.select(avalanche.id)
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
  "clears a direct recovery failure with its owner and never closes the header from another picker",
  () =>
    Effect.gen(function* () {
      const wallet = yield* makeTestWallet({
        initialState,
        selectNetwork: ({ intent, chainId }) =>
          intent === "Recovery"
            ? Effect.fail(
                new WalletSwitchError({
                  cause: "declined",
                  operation: "chain",
                  target: chainId,
                })
              )
            : Effect.succeed(true),
      });
      const layer = WalletChainSelection.layer.pipe(
        Layer.provideMerge(Layer.mergeAll(wallet.layer, WalletModal.layer))
      );
      yield* Effect.gen(function* () {
        const selection = yield* WalletChainSelection;
        const modal = yield* WalletModal;
        yield* modal.chainOpen.set(true);
        const recovery = yield* Effect.forkChild(
          selection.selectScoped({ intent: "Recovery", chainId: avalanche.id })
        );
        const failed = yield* selection.selection.pipe(
          Stream.filter(({ failedChainId }) => failedChainId !== undefined),
          Stream.runHead
        );
        expect(failed).toEqual(Option.some({ failedChainId: avalanche.id }));
        yield* Fiber.interrupt(recovery);
        expect(yield* Stream.runHead(selection.selection)).toEqual(
          Option.some({})
        );
        yield* selection.selectScoped({
          intent: "Picker",
          chainId: avalanche.id,
        });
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
        initialState,
        selectNetwork: () =>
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
          chainSelection.selectScoped({
            intent: "Picker",
            chainId: avalanche.id,
          })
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
