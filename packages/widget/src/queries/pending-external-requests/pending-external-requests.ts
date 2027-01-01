import { Effect, Schema, Stream } from "effect";
import { Query } from "effect/ui";

import { YieldAction } from "../../domain/earn/action-models.ts";
import { TransactionId } from "../../domain/identity/identifiers.ts";
import {
  ExternalRequests,
  type ExternalRequestsSnapshot,
} from "../../services/external-requests/external-requests.ts";
import { WalletScopeOwnerArgs } from "../conventions.ts";

const unread: ExternalRequestsSnapshot = { actions: [], progress: new Map() };

const Progress = Schema.Struct({
  approved: Schema.Boolean,
  approvals: Schema.optionalKey(
    Schema.Struct({ received: Schema.Int, required: Schema.Int })
  ),
  url: Schema.optionalKey(Schema.String),
});

/**
 * The owner's External Transaction Requests as the ExternalRequests service
 * last read them; empty until it has. The service polls, whether or not
 * anything watches this.
 */
export class PendingExternalRequests extends Query.StreamService<PendingExternalRequests>()(
  "@stakekit/widget/queries/PendingExternalRequests",
  {
    args: { owner: WalletScopeOwnerArgs },
    idleTimeToLive: 0,
    server: false,
    success: Schema.Struct({
      actions: Schema.Array(Schema.toType(YieldAction)),
      progress: Schema.ReadonlyMap(TransactionId, Progress),
    }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const requests = yield* ExternalRequests;
      return ({ owner }) =>
        requests
          .snapshots(owner)
          .pipe(Stream.map((snapshot) => snapshot ?? unread));
    })
  );
}
