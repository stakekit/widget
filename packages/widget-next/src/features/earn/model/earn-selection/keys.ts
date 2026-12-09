import { Data } from "effect";

import type { YieldCategory } from "#legacy/domain/earn/contract.ts";
import type { YieldId } from "#legacy/domain/identity/identifiers.ts";
import type { Network } from "#legacy/domain/network/network.ts";
import type { WalletScopeKey } from "#legacy/domain/wallet/wallet-scope.ts";

export class YieldCatalogKey extends Data.TaggedClass("YieldCatalogKey")<{
  category: YieldCategory | null;
  network: Network;
  token: string | null;
  yieldIds: ReadonlyArray<YieldId>;
}> {
  constructor(input: {
    readonly category: YieldCategory | null;
    readonly network: Network;
    readonly token?: string | null;
    readonly yieldIds: ReadonlyArray<YieldId>;
  }) {
    super({
      category: input.category,
      network: input.network,
      token: input.token ?? null,
      yieldIds: [...new Set(input.yieldIds)].sort(),
    });
  }
}

export class PositionsDataKey extends Data.TaggedClass("PositionsDataKey")<{
  scope: WalletScopeKey | null;
}> {}

export class TokenOptionsKey extends Data.TaggedClass("TokenOptionsKey")<{
  scope: WalletScopeKey | null;
  category: YieldCategory | null;
}> {}

export class YieldValidatorsKey extends Data.TaggedClass("YieldValidatorsKey")<{
  network: Network | null;
  selectedYieldId: YieldId;
}> {
  constructor(input: {
    readonly network?: Network | null;
    readonly selectedYieldId: YieldId;
  }) {
    super({ ...input, network: input.network ?? null });
  }
}

export class YieldValidatorsPullKey extends Data.TaggedClass(
  "YieldValidatorsPullKey"
)<{
  search: string | null;
}> {}
