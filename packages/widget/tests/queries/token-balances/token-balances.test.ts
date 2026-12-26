import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import type { TokenBalanceScanCommand } from "../../../src/domain/finance/models.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { walletScopeOwnerArgs } from "../../../src/queries/conventions.ts";
import { TokenBalances } from "../../../src/queries/token-balances/token-balances.ts";
import type { LegacyResourceSource } from "../../../src/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  advance,
  flush,
  legacyResourceSourceLayer,
  queryTestLayer,
  unreachable,
  watch,
} from "../../support/queries.ts";

const checksumAddress = Schema.decodeSync(WalletAddress)(
  "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"
);
const lowercaseAddress = Schema.decodeSync(WalletAddress)(
  checksumAddress.toLowerCase()
);

const scope = new WalletScopeKey({
  additionalAddresses: {
    lidoStakeAccounts: [],
    stakeAccounts: ["stake-account", "stake-account"],
  },
  address: checksumAddress,
  network: "ethereum",
});

const provideBalances = (
  scanTokenBalances: LegacyResourceSource["Service"]["scanTokenBalances"]
) =>
  Effect.provide(
    queryTestLayer(
      TokenBalances.layer.pipe(
        Layer.provide(legacyResourceSourceLayer({ scanTokenBalances }))
      )
    )
  );

describe("TokenBalances", () => {
  it.effect(
    "shares one scan across additional addresses and EVM address casing",
    () => {
      const scanTokenBalances = vi.fn((_command: TokenBalanceScanCommand) =>
        Effect.succeed([])
      );
      return Effect.gen(function* () {
        yield* TokenBalances.get(walletScopeOwnerArgs(scope));
        yield* TokenBalances.get(
          walletScopeOwnerArgs(
            new WalletScopeKey({
              additionalAddresses: { binanceBeaconAddress: "bnb-address" },
              address: lowercaseAddress,
              network: "ethereum",
            })
          )
        );

        expect(scanTokenBalances.mock.calls).toEqual([
          [{ address: lowercaseAddress, network: "ethereum" }],
        ]);
      }).pipe(provideBalances(scanTokenBalances));
    }
  );

  it.effect("fails with the request's error and recovers on retry", () => {
    let offline = true;
    const requestError = unreachable("token-balances-scan");
    return Effect.gen(function* () {
      const args = walletScopeOwnerArgs(scope);
      const balances = yield* watch(TokenBalances.changes(args));
      expect(Option.getOrThrow(AsyncResult.error(balances.latest()))).toBe(
        requestError
      );

      offline = false;
      yield* TokenBalances.invalidate(args);
      yield* flush;
      expect(AsyncResult.getOrThrow(balances.latest())).toEqual([]);
    }).pipe(
      provideBalances(() =>
        offline ? Effect.fail(requestError) : Effect.succeed([])
      )
    );
  });

  it.effect(
    "scans again when the owner's balances are invalidated, in any address casing",
    () => {
      const scanTokenBalances = vi.fn((_command: TokenBalanceScanCommand) =>
        Effect.succeed([])
      );
      return Effect.gen(function* () {
        yield* watch(TokenBalances.changes(walletScopeOwnerArgs(scope)));

        // As a finished Transaction Workflow does, for its Wallet Scope.
        yield* Reactivity.invalidate(
          resourceInvalidationKeys.walletBalances(scope)
        );
        yield* flush;
        expect(scanTokenBalances).toHaveBeenCalledTimes(2);

        yield* Reactivity.invalidate(
          resourceInvalidationKeys.walletBalances(
            new WalletScopeKey({
              address: Schema.decodeSync(WalletAddress)(
                "0x0000000000000000000000000000000000000001"
              ),
              network: "ethereum",
            })
          )
        );
        yield* flush;
        expect(scanTokenBalances).toHaveBeenCalledTimes(2);
      }).pipe(provideBalances(scanTokenBalances));
    }
  );

  it.effect(
    "scans every minute while shown, skips while hidden and scans once when shown",
    () => {
      const scanTokenBalances = vi.fn((_command: TokenBalanceScanCommand) =>
        Effect.succeed([])
      );
      return Effect.gen(function* () {
        yield* watch(TokenBalances.changes(walletScopeOwnerArgs(scope)));
        expect(scanTokenBalances).toHaveBeenCalledTimes(1);

        yield* advance("1 minute");
        expect(scanTokenBalances).toHaveBeenCalledTimes(2);

        yield* TestQuery.setVisible(false);
        yield* advance("4 minutes");
        expect(scanTokenBalances).toHaveBeenCalledTimes(2);

        yield* TestQuery.setVisible(true);
        yield* flush;
        expect(scanTokenBalances).toHaveBeenCalledTimes(3);

        yield* advance("59 seconds");
        expect(scanTokenBalances).toHaveBeenCalledTimes(3);
        yield* advance("1 second");
        expect(scanTokenBalances).toHaveBeenCalledTimes(4);
      }).pipe(provideBalances(scanTokenBalances));
    }
  );
});
