import { Data } from "effect";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type { YieldId } from "../../../../domain/identity/identifiers.ts";
import type { Network } from "../../../../domain/network/network.ts";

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
