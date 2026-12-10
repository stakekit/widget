import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Reactivity } from "effect/reactivity";

import { EarnPosition } from "../../../src/domain/earn/balance.ts";
import type { EarnYieldBalancesResponse } from "../../../src/domain/earn/responses.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  WalletScopeKey,
  walletScopeOwnerKey,
} from "../../../src/domain/wallet/wallet-scope.ts";
import { walletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import { SingleYieldBalances } from "../../../src/queries/single-yield-balances/single-yield-balances.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../fixtures/index.ts";
import {
  flush,
  queryTestLayer,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const yieldModel = yieldApiYieldFixture();
const otherYield = YieldId.make("ethereum-eth-lido-staking");
const firstWallet = WalletAddress.make(
  "0x00000000000000000000000000000000000000a1"
);
const secondWallet = WalletAddress.make(
  "0x00000000000000000000000000000000000000b2"
);

const position = Schema.decodeSync(EarnPosition)({
  balances: [yieldBalanceFixture()],
  outputTokenBalance: null,
  yieldId: yieldModel.id,
});

const walletScope = (address: WalletAddress) =>
  new WalletScopeKey({ address, network: "ethereum" });

const balancesArgs = (address: WalletAddress, yieldId = yieldModel.id) => ({
  owner: walletScopeOwnerArgs(walletScope(address)),
  yieldId,
});

const makeSource = () =>
  vi.fn(
    (_request: {
      readonly address: WalletAddress;
      readonly yieldId: YieldId;
    }): Effect.Effect<EarnYieldBalancesResponse> => Effect.succeed(position)
  );

const provideBalances = (
  getSingleYieldBalances: ReturnType<typeof makeSource>
) =>
  Effect.provide(
    queryTestLayer(
      SingleYieldBalances.layer.pipe(
        Layer.provide(yieldResourceSourceLayer({ getSingleYieldBalances }))
      )
    )
  );

describe("SingleYieldBalances", () => {
  it.effect(
    "shares one read per wallet and Yield and reads another wallet or Yield on its own",
    () => {
      const getSingleYieldBalances = makeSource();
      return Effect.gen(function* () {
        yield* SingleYieldBalances.get(balancesArgs(firstWallet));
        yield* SingleYieldBalances.get(balancesArgs(firstWallet));
        yield* SingleYieldBalances.get(balancesArgs(secondWallet));
        yield* SingleYieldBalances.get(balancesArgs(firstWallet, otherYield));

        expect(getSingleYieldBalances.mock.calls).toEqual([
          [{ address: firstWallet, yieldId: yieldModel.id }],
          [{ address: secondWallet, yieldId: yieldModel.id }],
          [{ address: firstWallet, yieldId: otherYield }],
        ]);
      }).pipe(provideBalances(getSingleYieldBalances));
    }
  );

  it.effect("reads a wallet's balances again when they are invalidated", () => {
    const getSingleYieldBalances = makeSource();
    return Effect.gen(function* () {
      yield* watch(SingleYieldBalances.changes(balancesArgs(firstWallet)));
      yield* watch(SingleYieldBalances.changes(balancesArgs(secondWallet)));

      yield* Reactivity.invalidate(
        resourceInvalidationKeys.singleYieldBalances(walletScope(secondWallet))
      );
      yield* flush;

      expect(
        getSingleYieldBalances.mock.calls.map(([request]) => request.address)
      ).toEqual([firstWallet, secondWallet, secondWallet]);
    }).pipe(provideBalances(getSingleYieldBalances));
  });

  it.effect(
    "shares one read across an EVM wallet's address casing and reads it again when its owner is invalidated",
    () => {
      const checksummed = WalletAddress.make(
        "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"
      );
      const lowercase = WalletAddress.make(checksummed.toLowerCase());
      const getSingleYieldBalances = makeSource();
      return Effect.gen(function* () {
        yield* watch(SingleYieldBalances.changes(balancesArgs(checksummed)));
        yield* watch(SingleYieldBalances.changes(balancesArgs(lowercase)));

        // As a finished Transaction Workflow does, for its lowercased owner.
        yield* Reactivity.invalidate(
          resourceInvalidationKeys.singleYieldBalances(
            walletScopeOwnerKey(walletScope(checksummed))
          )
        );
        yield* flush;

        expect(
          getSingleYieldBalances.mock.calls.map(([request]) => request.address)
        ).toEqual([lowercase, lowercase]);
      }).pipe(provideBalances(getSingleYieldBalances));
    }
  );
});
