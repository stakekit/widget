import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Reactivity } from "effect/reactivity";

import type { GasBalancesCommand } from "../../../src/domain/finance/models.ts";
import {
  TokenAddress,
  WalletAddress,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  GasTokenBalances,
  walletScopeGasTokenBalancesArgs,
} from "../../../src/queries/gas-token-balances/gas-token-balances.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import {
  flush,
  legacyResourceSourceLayer,
  queryTestLayer,
  watch,
} from "../../support/queries.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x1234567890123456789012345678901234567890"
);
const usdc = Schema.decodeSync(TokenAddress)(
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"
);
const scope = new WalletScopeKey({
  additionalAddresses: null,
  address,
  network: "ethereum",
});

describe("GasTokenBalances args", () => {
  it("reads the native token of the Wallet Scope's own network by default", () => {
    expect(walletScopeGasTokenBalancesArgs(scope).command.addresses).toEqual([
      { address, network: "ethereum" },
    ]);
  });

  it("reads the gas token on its own network, even when it is not the scope's", () => {
    expect(
      walletScopeGasTokenBalancesArgs(scope, { address: usdc, network: "base" })
        .command.addresses
    ).toEqual([{ address, network: "base", tokenAddress: usdc }]);
  });
});

describe("GasTokenBalances", () => {
  it.effect(
    "shares one read per scope and token, and reads it again when the wallet's balances are invalidated",
    () => {
      const getGasTokenBalances = vi.fn((_command: GasBalancesCommand) =>
        Effect.succeed([])
      );
      return Effect.gen(function* () {
        yield* watch(
          GasTokenBalances.changes(walletScopeGasTokenBalancesArgs(scope))
        );
        yield* GasTokenBalances.get(
          walletScopeGasTokenBalancesArgs(
            new WalletScopeKey({
              additionalAddresses: null,
              address,
              network: "ethereum",
            })
          )
        );
        expect(getGasTokenBalances).toHaveBeenCalledTimes(1);

        yield* Reactivity.invalidate(
          resourceInvalidationKeys.walletBalances(scope)
        );
        yield* flush;
        expect(getGasTokenBalances).toHaveBeenCalledTimes(2);
      }).pipe(
        Effect.provide(
          queryTestLayer(
            GasTokenBalances.layer.pipe(
              Layer.provide(legacyResourceSourceLayer({ getGasTokenBalances }))
            )
          )
        )
      );
    }
  );
});
