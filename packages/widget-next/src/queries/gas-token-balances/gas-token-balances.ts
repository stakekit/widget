import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import {
  GasBalancesCommand,
  TokenBalance,
} from "#legacy/domain/finance/models.ts";
import type { Token } from "#legacy/domain/token/token.ts";
import { isWalletNetwork } from "#legacy/domain/wallet/network.ts";
import { WalletScopeKey } from "#legacy/domain/wallet/wallet-scope.ts";
import { LegacyResourceSource } from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import { ApiReadError } from "../conventions.ts";

type GasTokenBalancesArgs = { readonly command: GasBalancesCommand };

/**
 * The args for a Wallet Scope's gas token balance: `token` on its network,
 * or, unset, the native token of the scope's own network.
 */
export const walletScopeGasTokenBalancesArgs = (
  scope: Pick<WalletScopeKey, "additionalAddresses" | "address" | "network">,
  token?: Pick<Token, "address" | "network">
): GasTokenBalancesArgs => ({
  command: {
    addresses: [
      {
        address: scope.address,
        ...(scope.additionalAddresses
          ? { additionalAddresses: scope.additionalAddresses }
          : {}),
        network: token?.network ?? scope.network,
        ...(token?.address ? { tokenAddress: token.address } : {}),
      },
    ],
  },
});

/**
 * The gas token balances of the addresses in a command, read again whenever
 * the balances of one of their wallets are invalidated.
 */
export class GasTokenBalances extends Query.Service<GasTokenBalances>()(
  "@stakekit/widget-next/queries/GasTokenBalances",
  {
    args: { command: GasBalancesCommand },
    success: Schema.Array(Schema.toType(TokenBalance)),
    error: ApiReadError,
    staleTime: "30 seconds",
    reactivityKeys: ({ command }) =>
      command.addresses.flatMap((address) =>
        isWalletNetwork(address.network)
          ? resourceInvalidationKeys.walletBalances(
              new WalletScopeKey({
                additionalAddresses: address.additionalAddresses ?? null,
                address: address.address,
                network: address.network,
              })
            )
          : []
      ),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* LegacyResourceSource;
      return ({ command }) => source.getGasTokenBalances(command);
    })
  );
}
