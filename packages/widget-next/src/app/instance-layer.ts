import { Layer } from "effect";
import { Reactivity } from "effect/reactivity";

import { apiLayer } from "#legacy/services/api/runtime.ts";
import { WidgetDomainEvents } from "#legacy/services/events/widget-domain-events.ts";
import { EvmRpc } from "#legacy/services/evm-rpc/evm-rpc.ts";
import { GeoBlockService } from "#legacy/services/geoblocking.ts";
import { WidgetPersistence } from "#legacy/services/persistence/widget-persistence.ts";
import { TrackingService } from "#legacy/services/tracking/tracking-service.ts";
import { TransactionWorkflowService } from "#legacy/services/transaction-workflow/transaction-workflow-service.ts";
import { WalletChainSelection } from "#legacy/services/wallet/wallet-chain-selection.ts";
import { WalletClipboard } from "#legacy/services/wallet/wallet-clipboard.ts";
import { WalletModal } from "#legacy/services/wallet/wallet-modal.ts";
import { WalletService } from "#legacy/services/wallet/wallet-service.ts";
import { RevealedBalances } from "#legacy/services/zama/revealed-balances.ts";
import { ZamaService } from "#legacy/services/zama/zama-service.ts";

import { TrackEvent } from "../features/tracking/views.ts";
import { ActionSimulation } from "../queries/action-simulation/action-simulation.ts";
import {
  ActivityAction,
  ActivityCount,
  ActivityHistory,
  BorrowActivityAction,
} from "../queries/activity-history/activity-history.ts";
import { BorrowIntegrations } from "../queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../queries/borrow-markets/borrow-markets.ts";
import { BorrowPositionData } from "../queries/borrow-positions/borrow-positions.ts";
import {
  CampaignPayouts,
  WalletCampaignRewards,
} from "../queries/campaign-rewards/campaign-rewards.ts";
import { queryCacheLayer } from "../queries/conventions.ts";
import { EarnTokenCatalog } from "../queries/earn-token-catalog/earn-token-catalog.ts";
import { GasTokenBalances } from "../queries/gas-token-balances/gas-token-balances.ts";
import { InFlightCancels } from "../queries/in-flight-cancels/in-flight-cancels.ts";
import { ProjectCampaigns } from "../queries/project-campaigns/project-campaigns.ts";
import {
  RevealedHandles,
  RevealedValues,
} from "../queries/revealed-balances/revealed-balances.ts";
import { SingleYieldBalances } from "../queries/single-yield-balances/single-yield-balances.ts";
import { TokenBalances } from "../queries/token-balances/token-balances.ts";
import { TokenPrices } from "../queries/token-prices/token-prices.ts";
import {
  PreferredValidators,
  Validators,
  ValidatorsAtAddress,
  ValidatorsAtAddresses,
} from "../queries/validator-directory/validator-directory.ts";
import { WidgetHealth } from "../queries/widget-health/widget-health.ts";
import { YieldDirectory } from "../queries/yield-directory/yield-directory.ts";
import {
  YieldKycStatus,
  YieldRewardRateHistory,
  YieldTvlHistory,
} from "../queries/yield-insights/yield-insights.ts";
import { YieldOpportunity } from "../queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../queries/yield-provider/yield-provider.ts";
import { YieldRewardsSummary } from "../queries/yield-rewards-summary/yield-rewards-summary.ts";
import { WidgetConfigService } from "../services/config/widget-config.ts";
import { RichErrorService } from "../services/errors/rich-error-service.ts";
import { ExternalNavigation } from "../services/navigation/external-navigation.ts";
import { WidgetTranslation } from "../services/translation/widget-translation.ts";
import { walletSdkReleaseLayer } from "./wallet-sdk-release.ts";

/**
 * The services of one Widget Instance (spec §4), built once when it mounts:
 * configuration, query cache over the instance's Reactivity, persistence,
 * tracking (its host sink is `HostEvents`), translation, rich error,
 * geo-blocking, the API, `ExternalNavigation` and the queries' fetchers.
 * The old package's services come through `#legacy/services`, over the
 * configuration and rich error this package reshaped.
 */
export const instanceLayer = (() => {
  const legacyConfig = WidgetConfigService.legacyLayer;
  const richErrors = RichErrorService.legacyLayer.pipe(
    Layer.provideMerge(RichErrorService.layer)
  );
  const api = apiLayer.pipe(
    Layer.provide([
      legacyConfig,
      richErrors,
      GeoBlockService.layer,
      RevealedBalances.layer,
    ])
  );
  const tracking = TrackingService.layer.pipe(Layer.provide(legacyConfig));
  const queries = Layer.mergeAll(
    ActionSimulation.layer,
    ActivityAction.layer,
    ActivityCount.layer,
    ActivityHistory.layer,
    BorrowActivityAction.layer,
    BorrowIntegrations.layer,
    BorrowMarkets.layer,
    // Reads the integrations through the cache.
    BorrowPositionData.layer.pipe(Layer.provide(BorrowIntegrations.layer)),
    CampaignPayouts.layer,
    EarnTokenCatalog.layer,
    GasTokenBalances.layer,
    InFlightCancels.layer,
    PreferredValidators.layer,
    ProjectCampaigns.layer,
    RevealedHandles.layer,
    RevealedValues.layer,
    SingleYieldBalances.layer,
    TokenBalances.layer,
    TokenPrices.layer,
    Validators.layer,
    ValidatorsAtAddress.layer,
    ValidatorsAtAddresses.layer,
    WidgetHealth.layer,
    YieldDirectory.layer,
    YieldKycStatus.layer,
    WalletCampaignRewards.layer,
    YieldOpportunity.layer,
    YieldPositions.layer,
    YieldProviders.layer,
    YieldRewardRateHistory.layer,
    YieldRewardsSummary.layer,
    YieldTvlHistory.layer
  ).pipe(Layer.provide([api, RevealedBalances.layer]));
  return Layer.mergeAll(
    legacyConfig,
    richErrors,
    api,
    queries,
    GeoBlockService.layer,
    RevealedBalances.layer,
    WidgetPersistence.layer,
    TrackEvent.layer.pipe(Layer.provideMerge(tracking)),
    WidgetTranslation.layer,
    WidgetDomainEvents.layer,
    WalletClipboard.layer,
    WalletModal.layer,
    ExternalNavigation.layer,
    // The cache reads the Reactivity its queries' `reactivityKeys` listen on
    // where it is built; the service writers publish to the same one.
    queryCacheLayer.pipe(Layer.provideMerge(Reactivity.layer))
  );
})();

/**
 * The wallet and the Transaction Workflow (spec §4, §5), built over the
 * instance's services once its Wallet Topology is known. Building it reads
 * the enabled networks; it fails when the wallets cannot start.
 */
export const walletLayer = (() => {
  const wallet = WalletService.defaultLayer;
  const evmRpc = EvmRpc.layer.pipe(Layer.provide(wallet));
  const zama = ZamaService.layer.pipe(Layer.provide(wallet));
  return Layer.mergeAll(
    wallet,
    evmRpc,
    zama,
    WalletChainSelection.layer.pipe(Layer.provide(wallet)),
    TransactionWorkflowService.layer.pipe(
      Layer.provide([wallet, evmRpc, zama])
    ),
    walletSdkReleaseLayer.pipe(Layer.provide(wallet))
  );
})();
