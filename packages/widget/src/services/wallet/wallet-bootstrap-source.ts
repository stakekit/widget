import { Context, type Effect, Schema } from "effect";

import type { EarnYield } from "../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../domain/identity/identifiers.ts";
import type { EnabledWalletNetworks } from "../../domain/wallet/models.ts";

export class WalletBootstrapSourceReadError extends Schema.TaggedError<
  WalletBootstrapSourceReadError,
  { readonly brand: unique symbol }
>()("WalletBootstrapSourceReadError", {
  cause: Schema.Defect(),
}) {}

type WalletBootstrapSourceService = {
  readonly getEnabledWalletNetworks: Effect.Effect<
    EnabledWalletNetworks,
    WalletBootstrapSourceReadError
  >;
  readonly getOpportunity: (
    yieldId: YieldId
  ) => Effect.Effect<EarnYield, WalletBootstrapSourceReadError>;
};

export class WalletBootstrapSource extends Context.Service<
  WalletBootstrapSource,
  WalletBootstrapSourceService
>()(
  "@stakekit/widget/services/wallet/wallet-bootstrap-source/WalletBootstrapSource"
) {}
