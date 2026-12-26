/**
 * What Activity's views read of the wallet's External Requests: the one
 * Resource, PendingExternalRequests, while the host wallet tracks its
 * requests. Views render its result; they never hold a copy of it.
 */
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";

import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import { PendingExternalRequests } from "../../../queries/pending-external-requests/pending-external-requests.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import type { ExternalRequestsSnapshot } from "../../../services/external-requests/external-requests.ts";
import { canTrackExternalRequests } from "../../../services/wallet/external-provider.ts";

export type PendingExternalResult = AsyncResult.AsyncResult<
  Query.Success<typeof PendingExternalRequests>,
  Query.Error<typeof PendingExternalRequests>
>;

/**
 * The query declaration of the owner's External Requests: none without an
 * owner, or while the host wallet can't track its requests.
 */
export const pendingExternalQuery = <
  I extends Readonly<{
    reads: Readonly<{ instance: Readonly<{ configuration: WidgetConfig }> }>;
  }>,
>(
  ownerOf: (input: I) => WalletScopeKey | null
) => ({
  query: PendingExternalRequests,
  dropPrevious: true,
  args: (input: I) => {
    const owner = ownerOf(input);
    return owner === null ||
      !canTrackExternalRequests(
        input.reads.instance.configuration.externalProviders
      )
      ? undefined
      : { owner: walletScopeOwnerArgs(owner) };
  },
});

/** The External Requests read so far; null until first read. */
export const pendingExternalOf = (
  result: PendingExternalResult
): ExternalRequestsSnapshot | null =>
  Option.getOrNull(AsyncResult.value(result));
