import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { YieldAction } from "../../domain/earn/action-models.ts";
import { WalletScopeOwnerKey } from "../../domain/wallet/wallet-scope.ts";
import { ExternalRequests } from "../../services/external-requests/external-requests.ts";
import { WalletScopeOwnerArgs } from "../conventions.ts";

const ExternalProgress = Schema.Struct({
  approved: Schema.Boolean,
  approvals: Schema.optionalKey(
    Schema.Struct({ received: Schema.Int, required: Schema.Int })
  ),
  url: Schema.optionalKey(Schema.String),
});

/**
 * The Wallet Scope Owner's External Requests as ExternalRequests last
 * reconciled them: the actions whose request the host still holds or whose
 * next step can continue, and the host's progress by Yield transaction id.
 * It follows the one reconciliation, which owns discovery and its polling;
 * empty while the reconciliation observes another owner or none.
 */
export class PendingExternalRequests extends Query.StreamService<PendingExternalRequests>()(
  "@stakekit/widget/queries/PendingExternalRequests",
  {
    args: { owner: WalletScopeOwnerArgs },
    success: Schema.Struct({
      actions: Schema.Array(Schema.toType(YieldAction)),
      progress: Schema.ReadonlyMap(Schema.String, ExternalProgress),
    }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const requests = yield* ExternalRequests;
      return ({ owner }) => requests.snapshots(new WalletScopeOwnerKey(owner));
    })
  );
}
