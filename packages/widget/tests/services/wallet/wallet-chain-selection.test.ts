import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Layer, Option, Stream } from "effect";
import { TestClock } from "effect/testing";
import { avalanche, mainnet } from "viem/chains";

import {
  getWalletRoutingId,
  type WalletNetwork,
  type WalletRoutingId,
} from "../../../src/domain/wallet/network.ts";
import { toWagmiChainId } from "../../../src/services/wallet/internal/wagmi-seam.ts";
import { WalletChainSelection } from "../../../src/services/wallet/wallet-chain-selection.ts";
import { WalletSwitchError } from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import type { NormalizedWalletState } from "../../../src/services/wallet/wallet-state.ts";
import {
  makeTestWallet,
  type TestWalletBehaviorOptions,
} from "../../support/services/wallet-service.ts";
import {
  connectedWallet,
  rawConnector,
  unsupportedWallet,
} from "../../support/wallet.ts";

const initialState = connectedWallet({ connectorChains: [mainnet, avalanche] });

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
            )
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
      const declined = { value: true };
      const wallet = yield* makeTestWallet({
        initialState,
        selectNetwork: () =>
          Effect.suspend(() =>
            declined.value
              ? Effect.fail(switchFailure(avalanche.id))
              : Effect.void
          ),
      });
      const layer = WalletChainSelection.layer.pipe(
        Layer.provideMerge(Layer.mergeAll(wallet.layer, WalletModal.layer))
      );
      yield* Effect.gen(function* () {
        const selection = yield* WalletChainSelection;
        const modal = yield* WalletModal;
        yield* modal.chainOpen.set(true);
        const recovery = yield* Effect.forkChild(
          selection.selectScoped(avalanche.id)
        );
        const failed = yield* failedSelection;
        expect(failed).toEqual(Option.some({ failedChainId: avalanche.id }));
        yield* Fiber.interrupt(recovery);
        expect(yield* Stream.runHead(selection.selection)).toEqual(
          Option.some({})
        );
        declined.value = false;
        const picker = yield* Effect.forkChild(
          selection.selectScoped(avalanche.id)
        );
        yield* selection.selection.pipe(
          Stream.filter(
            ({ pendingChainId }) => pendingChainId === avalanche.id
          ),
          Stream.runHead
        );
        yield* wallet.setState(onAvalanche);
        yield* Fiber.join(picker);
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
          chainSelection.selectScoped(avalanche.id)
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

const onAvalanche = connectedWallet({
  chain: avalanche,
  connectorChains: [mainnet, avalanche],
});

const switchFailure = (chainId: number) =>
  new WalletSwitchError({
    cause: "declined",
    operation: "chain",
    target: chainId,
  });

/** The selection service over a test wallet, with the header dialog open. */
const withHeaderDialog = <A, E>(
  options: TestWalletBehaviorOptions &
    Readonly<{ initialState?: NormalizedWalletState }>,
  use: (
    wallet: Effect.Success<ReturnType<typeof makeTestWallet>>
  ) => Effect.Effect<A, E, WalletChainSelection | WalletModal>
) =>
  Effect.gen(function* () {
    const wallet = yield* makeTestWallet({
      ...options,
      initialState: options.initialState ?? initialState,
    });
    return yield* Effect.gen(function* () {
      yield* (yield* WalletModal).chainOpen.set(true);
      return yield* use(wallet);
    }).pipe(
      Effect.provide(
        WalletChainSelection.layer.pipe(
          Layer.provideMerge(Layer.mergeAll(wallet.layer, WalletModal.layer))
        )
      )
    );
  });

const failedSelection = Effect.flatMap(WalletChainSelection, (selection) =>
  selection.selection.pipe(
    Stream.filter(({ failedChainId }) => failedChainId !== undefined),
    Stream.runHead
  )
);

/** An answer from the connector alone must never close the dialog. */
const settleSwitch = (options: {
  readonly chosen?: WalletRoutingId;
  readonly from?: NormalizedWalletState;
  readonly to: NormalizedWalletState;
  readonly closes: boolean;
  readonly answer: Effect.Effect<void>;
  readonly recovery?: boolean;
}) =>
  Effect.gen(function* () {
    const chosen = options.chosen ?? avalanche.id;
    const started = yield* Deferred.make<void>();
    yield* withHeaderDialog(
      {
        initialState: options.from ?? initialState,
        selectNetwork: () =>
          Deferred.succeed(started, undefined).pipe(
            Effect.andThen(options.answer)
          ),
      },
      (wallet) =>
        Effect.gen(function* () {
          const selection = yield* WalletChainSelection;
          const modal = yield* WalletModal;
          const pending = yield* Effect.forkChild(
            options.recovery
              ? selection.selectScoped(chosen)
              : selection.select(chosen)
          );
          yield* Deferred.await(started);
          yield* TestClock.adjust("100 millis");
          expect(yield* modal.chainOpen.current).toBe(true);
          expect(yield* Stream.runHead(selection.selection)).toEqual(
            Option.some({ pendingChainId: chosen })
          );
          yield* wallet.setState(options.to);
          yield* Fiber.join(pending);
          expect(yield* modal.chainOpen.current).toBe(!options.closes);
          expect(yield* Stream.runHead(selection.selection)).toEqual(
            Option.some({})
          );
        })
    );
  });

it.effect(
  "closes on the requested network even if the connector never answers",
  () => settleSwitch({ answer: Effect.never, to: onAvalanche, closes: true })
);

it.effect("waits for the network after the connector answers", () =>
  settleSwitch({ answer: Effect.void, to: onAvalanche, closes: true })
);

const anotherAccount = connectedWallet({
  address: "0x2222222222222222222222222222222222222222",
  chain: avalanche,
  connectorChains: [mainnet, avalanche],
});

it.effect("does not close another account's network dialog", () =>
  settleSwitch({ answer: Effect.never, to: anotherAccount, closes: false })
);

it.effect(
  "closes when a raw host brings another account with the network",
  () =>
    settleSwitch({
      from: {
        ...initialState,
        connector: rawConnector,
      },
      answer: Effect.never,
      to: anotherAccount,
      closes: true,
    })
);

/** A wallet of another protocol on `network`, one of `networks`. */
const onNetwork = (
  network: WalletNetwork,
  address: string,
  networks: ReadonlyArray<WalletNetwork>
): NormalizedWalletState => {
  const chainOf = (each: WalletNetwork) => ({
    ...mainnet,
    id: toWagmiChainId(getWalletRoutingId(each)),
    name: each,
  });
  return {
    ...connectedWallet({
      address,
      chain: chainOf(network),
      connectorChains: networks.map(chainOf),
    }),
    network,
  };
};

const cosmosNetworks = ["cosmos", "osmosis", "juno"] as const;
const cosmosHub = onNetwork("cosmos", "cosmos1account", cosmosNetworks);

for (const { family, from, chosen, to } of [
  {
    family: "Cosmos",
    from: cosmosHub,
    chosen: "osmosis-1",
    to: onNetwork("osmosis", "osmo1account", cosmosNetworks),
  },
  {
    family: "Substrate",
    from: onNetwork("polkadot", "1account", ["polkadot", "bittensor"]),
    chosen: getWalletRoutingId("bittensor"),
    to: onNetwork("bittensor", "5account", ["polkadot", "bittensor"]),
  },
]) {
  it.effect(
    `closes when a ${family} wallet arrives with its address on the chosen network`,
    () => settleSwitch({ from, chosen, to, answer: Effect.never, closes: true })
  );
}

it.effect("does not close when a Cosmos wallet changes only its account", () =>
  settleSwitch({
    from: cosmosHub,
    chosen: "osmosis-1",
    to: onNetwork("cosmos", "cosmos1other", cosmosNetworks),
    answer: Effect.never,
    closes: false,
  })
);

it.effect("does not close when a Cosmos wallet lands on another network", () =>
  settleSwitch({
    from: cosmosHub,
    chosen: "osmosis-1",
    to: onNetwork("juno", "juno1account", cosmosNetworks),
    answer: Effect.never,
    closes: false,
  })
);

it.effect(
  "ends an unsupported wallet's direct recovery without closing the header",
  () =>
    settleSwitch({
      from: unsupportedWallet({ connectorChains: [mainnet, avalanche] }),
      answer: Effect.never,
      to: onAvalanche,
      closes: false,
      recovery: true,
    })
);

it.effect(
  "an old failure cannot close the dialog after another selection",
  () =>
    withHeaderDialog(
      { selectNetwork: () => Effect.fail(switchFailure(avalanche.id)) },
      (wallet) =>
        Effect.gen(function* () {
          const selection = yield* WalletChainSelection;
          const modal = yield* WalletModal;
          yield* selection.select(avalanche.id);
          yield* selection.select(137);
          yield* wallet.setState(onAvalanche);
          yield* TestClock.adjust("100 millis");
          expect(yield* modal.chainOpen.current).toBe(true);
          expect(yield* Stream.runHead(selection.selection)).toEqual(
            Option.some({ failedChainId: 137 })
          );
        })
    )
);

it.effect(
  "closes even when the network arrives long after a connector error",
  () =>
    withHeaderDialog(
      { selectNetwork: () => Effect.fail(switchFailure(avalanche.id)) },
      (wallet) =>
        Effect.gen(function* () {
          const selection = yield* WalletChainSelection;
          const modal = yield* WalletModal;
          yield* selection.select(avalanche.id);
          yield* TestClock.adjust("10 seconds");
          expect(yield* failedSelection).toEqual(
            Option.some({ failedChainId: avalanche.id })
          );
          yield* wallet.setState(onAvalanche);
          yield* modal.chainOpen.changes.pipe(
            Stream.filter((open) => !open),
            Stream.runHead
          );
          expect(yield* modal.chainOpen.current).toBe(false);
        })
    )
);
