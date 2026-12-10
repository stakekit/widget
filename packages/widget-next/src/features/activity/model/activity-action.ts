import { Schema } from "effect";

import { ActionId as BorrowActionId } from "../../../domain/borrow/ids.ts";
import type { Integration } from "../../../domain/borrow/integration.ts";
import type { Market } from "../../../domain/borrow/market.ts";
import type { BorrowNetwork } from "../../../domain/borrow/network.ts";
import type { BorrowActivityAction } from "../../../domain/borrow/responses.ts";
import type { BorrowToken } from "../../../domain/borrow/token.ts";
import type { YieldAction } from "../../../domain/earn/action-models.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { ActionId } from "../../../domain/identity/identifiers.ts";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";

/** A row of the Activity feed as the API reads it, by the API that owns it. */
export type ActivityHistoryEntry =
  | { readonly _tag: "yield"; readonly action: YieldAction }
  | BorrowActivityHistoryEntry;

export type BorrowActivityHistoryEntry = {
  readonly _tag: "borrow";
  readonly action: BorrowActivityAction;
  readonly network: BorrowNetwork;
};

export type YieldActivityItem = {
  readonly _tag: "yield";
  readonly actionData: YieldAction;
  readonly validatorsData: ReadonlyArray<EarnValidator>;
  readonly walletScope: WalletScopeKey;
  readonly yieldData: EarnYieldWithProvider | null;
};

/** Borrow rows open a Borrow receipt; continuation stays Yield-only. */
export type BorrowActivityItem = {
  readonly _tag: "borrow";
  readonly actionData: BorrowActivityAction;
  readonly integration: Integration | null;
  readonly market: Market | null;
  readonly network: BorrowNetwork;
  readonly token: BorrowToken | null;
  readonly walletScope: WalletScopeKey;
};

export type ActivityActionItem = YieldActivityItem | BorrowActivityItem;

/**
 * The action a selection names, by the API that owns it: Yield and Borrow
 * ids come from different APIs.
 */
export const ActivityTarget = Schema.Union([
  Schema.TaggedStruct("yield", { actionId: ActionId }),
  Schema.TaggedStruct("borrow", { actionId: BorrowActionId }),
]);
export type ActivityTarget = typeof ActivityTarget.Type;

export const activityTargetOf = (item: ActivityActionItem): ActivityTarget =>
  item._tag === "yield"
    ? { _tag: "yield", actionId: item.actionData.id }
    : { _tag: "borrow", actionId: item.actionData.id };
