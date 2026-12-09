import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Integration } from "#legacy/domain/borrow/integration.ts";
import { BorrowResourceSource } from "#legacy/services/api/resource-sources.ts";

import { BorrowReadError, borrowRead } from "../borrow-resource-error.ts";

/** Every Borrow integration; none when Borrow is off. */
export class BorrowIntegrations extends Query.Service<BorrowIntegrations>()(
  "@stakekit/widget-next/queries/BorrowIntegrations",
  {
    success: Schema.Array(Schema.toType(Integration)),
    error: BorrowReadError,
    staleTime: "1 minute",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* BorrowResourceSource;
      return () => source.getIntegrations.pipe(borrowRead([]));
    })
  );
}
