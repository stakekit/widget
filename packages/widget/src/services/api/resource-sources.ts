import { Context, Data, type Effect, type Option, Schema } from "effect";

import type { ActivityActionsPage } from "../../domain/activity/models.ts";
import type { ActivityActionsQuery } from "../../domain/activity/query.ts";
import type { BorrowFeatureDisabled } from "../../domain/borrow/availability.ts";
import type {
  ActionId as BorrowActionId,
  IntegrationId as BorrowIntegrationId,
} from "../../domain/borrow/ids.ts";
import type { Integration } from "../../domain/borrow/integration.ts";
import type { BorrowMarketsScope } from "../../domain/borrow/market.ts";
import type { BorrowNetwork } from "../../domain/borrow/network.ts";
import type {
  BorrowActionsPage,
  BorrowActivityAction,
  BorrowIntegrationPositionsResponse,
  BorrowIntegrationsResponse,
  BorrowMarketsResponse,
} from "../../domain/borrow/responses.ts";
import type {
  ActionCommand,
  ActionSimulation,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import type {
  CampaignPayoutPage,
  WalletCampaignRewardsPage,
} from "../../domain/earn/campaign-rewards.ts";
import type {
  YieldCampaign,
  YieldCampaignPage,
} from "../../domain/earn/campaign.ts";
import type { KycStatus } from "../../domain/earn/kyc.ts";
import type { EarnProviderPage } from "../../domain/earn/provider.ts";
import type {
  EarnLegacyTokenOptionsResponse,
  EarnPositionsResponse,
  EarnValidatorPage,
  EarnYieldBalancesResponse,
  EarnYieldPage,
} from "../../domain/earn/responses.ts";
import type { EarnYield } from "../../domain/earn/yield-schema.ts";
import type { KnownApiYieldType } from "../../domain/earn/yield.ts";
import type {
  GasBalancesCommand,
  GasTokenBalancesResponse,
  TokenBalanceScanCommand,
  TokenBalancesResponse,
  YieldBalancesCommand,
} from "../../domain/finance/models.ts";
import type {
  PriceRequest,
  PriceResponse,
} from "../../domain/finance/prices.ts";
import type { HealthStatus } from "../../domain/health/models.ts";
import type {
  ActionId,
  CampaignId,
  WalletAddress,
  YieldId,
} from "../../domain/identity/identifiers.ts";
import type { Network } from "../../domain/network/network.ts";
import type {
  HistoryPeriod,
  RewardRateHistoryResponse,
  TvlHistoryResponse,
  YieldRewardsSummary,
} from "../../domain/portfolio/models.ts";
import type { EnabledWalletNetworks } from "../../domain/wallet/models.ts";
import type * as BorrowApi from "../../generated/api/borrow.ts";
import { RichError } from "../errors/rich-error.ts";

/** An enter or exit to estimate without creating it. */
export type ActionSimulationRequest = {
  readonly command: ActionCommand;
  readonly intent: "enter" | "exit";
};

export type YieldDirectoryRequest = {
  readonly limit: number;
  readonly network?: Network;
  readonly offset: number;
  readonly token?: string;
  readonly types?: ReadonlyArray<EarnYield["mechanics"]["type"]>;
  readonly yieldIds?: ReadonlyArray<YieldId>;
};

export type ValidatorDirectoryRequest = {
  /** Matches every validator whose address contains it. */
  readonly address?: string;
  /** Matches the validators at exactly these addresses, in any case; at most 100. */
  readonly addresses?: ReadonlyArray<string>;
  readonly limit: number;
  readonly name?: string;
  readonly offset: number;
  readonly preferred?: boolean;
  readonly status?: "active";
  readonly yieldId: YieldId;
};

/** One page of the project's campaigns in one status the widget shows. */
export type ProjectCampaignsRequest = {
  readonly limit: number;
  readonly offset: number;
  readonly status: Exclude<YieldCampaign["status"], "ended">;
};

export type CampaignPayoutsRequest = {
  readonly address: WalletAddress;
  readonly campaignId: CampaignId;
  readonly limit: number;
  readonly offset: number;
};

export type EarnTokenCatalogRequest = {
  readonly network?: Network;
  /** Omit to include yields closed to deposits. */
  readonly enter?: true;
  readonly yieldTypes?: ReadonlyArray<KnownApiYieldType>;
};

export type BorrowActionsRequest = {
  readonly address: WalletAddress;
  readonly integrationId?: BorrowIntegrationId;
  readonly limit: number;
  readonly network: BorrowNetwork;
  readonly offset: number;
  readonly statuses?: NonNullable<
    BorrowApi.ActionsControllerGetActionsV1Params["statuses"]
  >;
};

export class MissingBorrowApiConfig extends Data.TaggedError(
  "MissingBorrowApiConfig"
)<{
  readonly message: string;
}> {}

/** How an API request failed, read once from the HTTP exchange. */
export const ApiFailure = Schema.TaggedUnion({
  /** The request never reached the API or got no answer. */
  Unreachable: {},
  /** The widget could not build the request (encoding or URL). */
  InvalidRequest: {},
  /** The API answered with an error status; `body` when it is presentable. */
  ErrorStatus: { status: Schema.Int, body: Schema.NullOr(RichError) },
  /** The API answered, but its body could not be read. */
  UnreadableResponse: { status: Schema.Int },
});
export type ApiFailure = typeof ApiFailure.Type;

/**
 * The Rich Error Identity the widget owns for a request the API never
 * answered; its Error Copy lives with the API's identities.
 */
const unreachableRichError: RichError = { message: "ApiUnreachableError" };

/**
 * The Rich Error Identity the widget owns for a 403 to creating an action
 * that says nothing the widget has Error Copy for. The API answers so where
 * the user's region is restricted.
 */
export const actionRefusedRichError: RichError = {
  message: "ActionRefusedError",
};

export class ApiRequestError extends Schema.TaggedError<
  ApiRequestError,
  { readonly brand: unique symbol }
>()("ApiRequestError", {
  operation: Schema.String,
  failure: ApiFailure,
  /** The client's original error, kept for diagnostics only. */
  cause: Schema.Defect(),
}) {
  /**
   * What the user is told: the API's explanation when it answered with one,
   * or the widget's no-answer copy.
   */
  get richError(): RichError | null {
    return ApiFailure.match(this.failure, {
      ErrorStatus: ({ body }) => body,
      InvalidRequest: () => null,
      Unreachable: () => unreachableRichError,
      UnreadableResponse: () => null,
    });
  }
}

export class ResponseDecodeError extends Schema.TaggedError<
  ResponseDecodeError,
  { readonly brand: unique symbol }
>()("ResponseDecodeError", {
  operation: Schema.String,
  issue: Schema.String,
  cause: Schema.Defect(),
}) {}

export class InputValidationError extends Schema.TaggedError<
  InputValidationError,
  { readonly brand: unique symbol }
>()("InputValidationError", {
  operation: Schema.String,
  issue: Schema.String,
  cause: Schema.Defect(),
}) {}

type ApiReadFailure = ApiRequestError | ResponseDecodeError;
type BorrowReadFailure =
  | ApiReadFailure
  | BorrowFeatureDisabled
  | MissingBorrowApiConfig;

type BorrowResourceSourceService = {
  readonly getIntegrations: Effect.Effect<
    typeof BorrowIntegrationsResponse.Type,
    BorrowReadFailure
  >;
  readonly getMarkets: (request: {
    readonly limit: number;
    readonly network: BorrowNetwork;
    readonly offset: number;
    readonly scope: BorrowMarketsScope;
  }) => Effect.Effect<typeof BorrowMarketsResponse.Type, BorrowReadFailure>;
  readonly getPositionData: (request: {
    readonly address: WalletAddress;
    readonly integrations: ReadonlyArray<Integration>;
    readonly network: BorrowNetwork;
  }) => Effect.Effect<
    typeof BorrowIntegrationPositionsResponse.Type,
    BorrowReadFailure
  >;
  readonly getAction: (
    actionId: BorrowActionId
  ) => Effect.Effect<Option.Option<BorrowActivityAction>, BorrowReadFailure>;
  readonly listActions: (
    request: BorrowActionsRequest
  ) => Effect.Effect<BorrowActionsPage, BorrowReadFailure>;
};

type LegacyResourceSourceService = {
  readonly getGasTokenBalances: (
    command: GasBalancesCommand
  ) => Effect.Effect<typeof GasTokenBalancesResponse.Type, ApiReadFailure>;
  readonly getPrices: (
    request: PriceRequest
  ) => Effect.Effect<
    typeof PriceResponse.Type,
    ApiReadFailure | InputValidationError
  >;
  readonly getTokenOptions: (
    request: EarnTokenCatalogRequest
  ) => Effect.Effect<
    typeof EarnLegacyTokenOptionsResponse.Type,
    ApiReadFailure
  >;
  readonly scanTokenBalances: (
    command: TokenBalanceScanCommand
  ) => Effect.Effect<typeof TokenBalancesResponse.Type, ApiReadFailure>;
};

type YieldResourceSourceService = {
  readonly getActivityAction: (
    actionId: ActionId
  ) => Effect.Effect<Option.Option<YieldAction>, ApiReadFailure>;
  readonly getEnabledWalletNetworks: Effect.Effect<
    EnabledWalletNetworks,
    ApiReadFailure
  >;
  readonly getHealth: Effect.Effect<HealthStatus, ApiReadFailure>;
  readonly getKycStatus: (request: {
    readonly address: WalletAddress;
    readonly yieldId: YieldId;
  }) => Effect.Effect<KycStatus, ApiReadFailure>;
  readonly getOpportunity: (
    yieldId: YieldId
  ) => Effect.Effect<EarnYield, ApiReadFailure>;
  readonly getPositions: (
    command: YieldBalancesCommand
  ) => Effect.Effect<typeof EarnPositionsResponse.Type, ApiReadFailure>;
  /** A wallet's fixed-window earnings; none when the Yield is untracked. */
  readonly getRewardsSummary: (request: {
    readonly address: WalletAddress;
    readonly yieldId: YieldId;
  }) => Effect.Effect<Option.Option<YieldRewardsSummary>, ApiReadFailure>;
  readonly getRewardRateHistory: (request: {
    readonly interval: "day" | "week";
    readonly period: HistoryPeriod;
    readonly yieldId: YieldId;
  }) => Effect.Effect<typeof RewardRateHistoryResponse.Type, ApiReadFailure>;
  readonly getSingleYieldBalances: (request: {
    readonly address: WalletAddress;
    readonly yieldId: YieldId;
  }) => Effect.Effect<EarnYieldBalancesResponse, ApiReadFailure>;
  readonly getTvlHistory: (request: {
    readonly interval: "day" | "week";
    readonly period: HistoryPeriod;
    readonly yieldId: YieldId;
  }) => Effect.Effect<typeof TvlHistoryResponse.Type, ApiReadFailure>;
  readonly listActivity: (
    query: ActivityActionsQuery
  ) => Effect.Effect<ActivityActionsPage, ApiReadFailure>;
  /** One page of every Yield Provider. */
  readonly listProviders: (request: {
    readonly limit: number;
    readonly offset: number;
  }) => Effect.Effect<EarnProviderPage, ApiReadFailure>;
  readonly listValidators: (
    request: ValidatorDirectoryRequest
  ) => Effect.Effect<typeof EarnValidatorPage.Type, ApiReadFailure>;
  readonly listYields: (
    request: YieldDirectoryRequest
  ) => Effect.Effect<typeof EarnYieldPage.Type, ApiReadFailure>;
  /** Estimates an enter or exit; the API creates no action. */
  readonly simulateAction: (
    request: ActionSimulationRequest
  ) => Effect.Effect<ActionSimulation, ApiReadFailure | InputValidationError>;
  /** One page of the project's campaigns in one status the widget shows. */
  readonly listProjectCampaigns: (
    request: ProjectCampaignsRequest
  ) => Effect.Effect<typeof YieldCampaignPage.Type, ApiReadFailure>;
  /** A wallet's rewards in every Campaign of the project it accrued in. */
  readonly listWalletCampaignRewards: (request: {
    readonly address: WalletAddress;
  }) => Effect.Effect<typeof WalletCampaignRewardsPage.Type, ApiReadFailure>;
  /** One page of a wallet's payouts in one Campaign, pending ones first. */
  readonly listCampaignPayouts: (
    request: CampaignPayoutsRequest
  ) => Effect.Effect<CampaignPayoutPage, ApiReadFailure>;
};

export class BorrowResourceSource extends Context.Service<
  BorrowResourceSource,
  BorrowResourceSourceService
>()("@stakekit/widget/services/api/resource-sources/BorrowResourceSource") {}

export class LegacyResourceSource extends Context.Service<
  LegacyResourceSource,
  LegacyResourceSourceService
>()("@stakekit/widget/services/api/resource-sources/LegacyResourceSource") {}

export class YieldResourceSource extends Context.Service<
  YieldResourceSource,
  YieldResourceSourceService
>()("@stakekit/widget/services/api/resource-sources/YieldResourceSource") {}
