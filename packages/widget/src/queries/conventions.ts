/**
 * The conventions every query of a Widget Instance follows (spec §4,
 * ADR 0003):
 *
 * - one `Query.Service` per Resource, with the Resource's `staleTime`;
 * - a query read ahead with `prefetch` gives its `staleTime` as a function,
 *   which only a success has: its first watcher reads again after a failed
 *   prefetch, instead of showing that failure for the whole `staleTime`;
 * - an entry nothing watches stays cached for `idleTimeToLive`;
 * - a scheduled refresh is a `refetchInterval`, which the cache pauses while
 *   the page is hidden and runs once when it is shown, if it came due;
 * - invalidation keys are `reactivityKeys` from
 *   `services/resource-invalidation.ts`, published by the service
 *   writers on the instance's one Reactivity service;
 * - a paged read that appends pages is a `Query.InfiniteService`;
 * - its error is the API read's own typed failure, so a component can
 *   present it (`rich-error.ts`).
 */
import { Schema } from "effect";
import { Query } from "effect/ui";

import { WalletAddress } from "../domain/identity/identifiers.ts";
import { WalletNetwork } from "../domain/wallet/network.ts";
import {
  type WalletScopeKey,
  walletScopeOwnerKey,
} from "../domain/wallet/wallet-scope.ts";
import {
  ApiRequestError,
  InputValidationError,
  ResponseDecodeError,
} from "../services/api/resource-sources.ts";

/** How long an entry nothing watches stays in the cache. */
const idleTimeToLive = "5 minutes";

/** The query cache of one Widget Instance. */
export const queryCacheLayer = Query.layer({ idleTimeToLive });

/** How an API read fails: no answer, an error answer, or an unreadable one. */
export const ApiReadError = Schema.Union([
  ApiRequestError,
  ResponseDecodeError,
]);
export type ApiReadError = typeof ApiReadError.Type;

/** An API read whose input the widget checks first may also fail on it. */
export const ApiInputReadError = Schema.Union([
  ApiRequestError,
  InputValidationError,
  ResponseDecodeError,
]);
export type ApiInputReadError = typeof ApiInputReadError.Type;

/** A Wallet Scope Owner: a wallet's address (lowercased on EVM) and network. */
export const WalletScopeOwnerArgs = Schema.Struct({
  address: WalletAddress,
  network: WalletNetwork,
});
export type WalletScopeOwnerArgs = typeof WalletScopeOwnerArgs.Type;

/**
 * The owner of a Wallet Scope as query args: one entry per wallet and
 * network, whatever its additional addresses or EVM address casing.
 */
export const walletScopeOwnerArgs = (
  scope: Pick<WalletScopeKey, "address" | "network">
): WalletScopeOwnerArgs => {
  const { address, network } = walletScopeOwnerKey(scope);
  return { address, network };
};
