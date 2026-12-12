import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { TronResource } from "../../../domain/earn/tron-resource.ts";
import { yieldSorts } from "../../../domain/earn/yield-sort.ts";
import { YieldCategorySchema } from "../../../services/navigation/routes.ts";
import { PageIntent } from "../../widget-shell/index.ts";
import { EntryBalanceReveal } from "../../yield-entry/index.ts";

export const Sheet = Schema.Literals([
  "token",
  "yield",
  "validator",
  "provider",
]);
export const EarnPageMessage = UiSchema.TaggedEnum({
  Settled: {},
  Ticked: { now: Schema.DateTimeUtc },
  ChangedAmount: { value: Schema.String },
  PressedMax: {},
  PressedMin: {},
  ToggledBalancePrecision: {},
  OpenedSheet: { sheet: Sheet },
  ClosedSheet: {},
  SearchedToken: { value: Schema.String },
  SearchedYield: { value: Schema.String },
  SelectedToken: { id: Schema.String },
  SelectedYield: { id: Schema.String },
  ChangedSortOpen: { open: Schema.Boolean },
  ChangedSort: { sort: Schema.Literals(yieldSorts) },
  ChangedRiskTip: { open: Schema.Boolean },
  ApproachedPage: PageIntent,
  PressedCta: {},
  PressedRetry: {},
  SearchedValidator: { value: Schema.String },
  PressedViewAllValidators: {},
  ReachedValidatorsEnd: {},
  SelectedValidator: { id: Schema.String },
  RemovedValidator: { id: Schema.String },
  SelectedProvider: { id: Schema.String },
  ChangedTronOpen: { open: Schema.Boolean },
  SelectedTron: { value: TronResource },
  PressedCampaignDetails: {},
  PressedCampaignOffer: {},
  PressedRevealBalance: {},
  PressedHideBalance: {},
  EndedReveal: { reveal: EntryBalanceReveal },
  RequestedCategory: { category: YieldCategorySchema },
});
