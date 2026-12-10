import { AsyncResult } from "effect/reactivity";

import type { YieldCategory } from "../../../domain/earn/contract.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getYieldCategory } from "../../../domain/earn/yield.ts";
import { tokenString } from "../../../domain/token/token.ts";
import type {
  CatalogYieldTarget,
  EarnTokenOption,
} from "./earn-selection/types.ts";

type ListedToken = Pick<EarnTokenOption, "token" | "availableYields">;

/** A yield with an earning campaign, and the selection that switches to it. */
export type CampaignOffer = {
  readonly yieldDto: EarnYieldWithProvider;
  readonly target: CatalogYieldTarget;
};

/**
 * The offer of `yieldDto`'s campaign beside the selected yield: null unless
 * the user could select it here, on the selected yield's network, through a
 * token of `tokenOptions` (its category's), and it takes deposits.
 */
export const getCampaignOffer = ({
  category,
  selectedYield,
  tokenOptions,
  yieldDto,
}: {
  readonly category: YieldCategory | null;
  readonly selectedYield: EarnYieldWithProvider;
  readonly tokenOptions: ReadonlyArray<ListedToken>;
  readonly yieldDto: EarnYieldWithProvider;
}): CampaignOffer | null => {
  if (
    yieldDto.id === selectedYield.id ||
    !yieldDto.status.enter ||
    yieldDto.token.network !== selectedYield.token.network
  ) {
    return null;
  }
  const listing = tokenOptions.filter((option) =>
    option.availableYields.includes(yieldDto.id)
  );
  // The yield's own token first, as a deep link to it would land.
  const option =
    listing.find(
      (candidate) =>
        tokenString(candidate.token) === tokenString(yieldDto.token)
    ) ?? listing[0];
  return option
    ? {
        yieldDto,
        target: {
          category,
          tokenKey: tokenString(option.token),
          yieldId: yieldDto.id,
        },
      }
    : null;
};

/**
 * The first campaign yield, in the order the API lists the campaigns, the
 * user could switch to, read with the catalog of its category (or the one
 * catalog without category grouping). Waits on a campaign's yield or tokens
 * still loading, so the first one wins; skips one that failed to load.
 */
export const firstCampaignOffer = <E>({
  candidates,
  categoryGrouping,
  catalogOf,
  selectedYield,
}: {
  readonly candidates: ReadonlyArray<
    AsyncResult.AsyncResult<EarnYieldWithProvider, E>
  >;
  readonly categoryGrouping: boolean;
  readonly catalogOf: (
    category: YieldCategory | null
  ) => AsyncResult.AsyncResult<ReadonlyArray<ListedToken>, E>;
  readonly selectedYield: EarnYieldWithProvider;
}): CampaignOffer | null => {
  for (const yieldResult of candidates) {
    if (AsyncResult.isInitial(yieldResult)) return null;
    if (!AsyncResult.isSuccess(yieldResult)) continue;
    const yieldDto = yieldResult.value;
    const category = categoryGrouping ? getYieldCategory(yieldDto) : null;
    if (categoryGrouping && !category) continue;
    const tokens = catalogOf(category);
    if (AsyncResult.isInitial(tokens)) return null;
    if (!AsyncResult.isSuccess(tokens)) continue;
    const offer = getCampaignOffer({
      category,
      selectedYield,
      tokenOptions: tokens.value,
      yieldDto,
    });
    if (offer) return offer;
  }
  return null;
};
