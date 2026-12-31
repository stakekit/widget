import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Integration } from "../../domain/borrow/integration.ts";
import { RejectedIntegration } from "../../domain/borrow/responses.ts";
import { BorrowResourceSource } from "../../services/api/resource-sources.ts";
import { BorrowReadError, borrowRead } from "../borrow-resource-error.ts";

/**
 * Every Borrow integration; none when Borrow is off. `rejected` names the
 * listed ones the widget can't read, which may still hold a wallet's loan.
 */
export class BorrowIntegrations extends Query.Service<BorrowIntegrations>()(
  "@stakekit/widget/queries/BorrowIntegrations",
  {
    success: Schema.Struct({
      items: Schema.Array(Schema.toType(Integration)),
      rejected: Schema.Array(Schema.toType(RejectedIntegration)),
    }),
    error: BorrowReadError,
    staleTime: "1 minute",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* BorrowResourceSource;
      return () =>
        source.getIntegrations.pipe(borrowRead({ items: [], rejected: [] }));
    })
  );
}
