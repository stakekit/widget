import { Effect, Layer, Option, Stream } from "effect";
import { Reactivity } from "effect/reactivity";
import { Query } from "effect/ui";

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
import {
  EarnTokenCatalog,
  EarnTokenOffers,
} from "../queries/earn-token-catalog/earn-token-catalog.ts";
import { GasTokenBalances } from "../queries/gas-token-balances/gas-token-balances.ts";
import { InFlightCancels } from "../queries/in-flight-cancels/in-flight-cancels.ts";
import { PendingExternalRequests } from "../queries/pending-external-requests/pending-external-requests.ts";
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
import { apiLayer } from "../services/api/runtime.ts";
import { RichErrorService } from "../services/errors/rich-error-service.ts";
import { WidgetDomainEvents } from "../services/events/widget-domain-events.ts";
import { EvmRpc } from "../services/evm-rpc/evm-rpc.ts";
import { ExternalRequests } from "../services/external-requests/external-requests.ts";
import { PageVisibility } from "../services/external-requests/page-visibility.ts";
import { GeoBlockService } from "../services/geoblocking.ts";
import { DeepLinkCoordinator } from "../services/navigation/deep-link-coordinator.ts";
import { WidgetPersistence } from "../services/persistence/widget-persistence.ts";
import { TrackingService } from "../services/tracking/tracking-service.ts";
import { DirectTransactionLedgers } from "../services/transaction-workflow/direct-transaction-ledgers.ts";
import { TransactionExecutions } from "../services/transaction-workflow/transaction-executions.ts";
import { TransactionWorkflowService } from "../services/transaction-workflow/transaction-workflow-service.ts";
import { WidgetTranslation } from "../services/translation/widget-translation.ts";
import { WalletChainSelection } from "../services/wallet/wallet-chain-selection.ts";
import { WalletClipboard } from "../services/wallet/wallet-clipboard.ts";
import {
  WalletIntegrationError,
  WalletOwnerMismatchError,
} from "../services/wallet/wallet-errors.ts";
import { WalletModal } from "../services/wallet/wallet-modal.ts";
import { WalletService } from "../services/wallet/wallet-service.ts";
import {
  disconnectedLedgerConnectorState,
  disconnectedNormalizedWalletState,
} from "../services/wallet/wallet-state.ts";
import { RevealedBalances } from "../services/zama/revealed-balances.ts";
import { ZamaService } from "../services/zama/zama-service.ts";

/**
 * The services of one Widget Instance (spec §4), built once when it mounts:
 * configuration, query cache over the instance's Reactivity, persistence,
 * tracking (its host sink is `HostEvents`), translation, rich error,
 * geo-blocking, the API and the queries' fetchers. The element provides
 * the host-facing ones (`HostEvents`, `ExternalNavigation`).
 */
export const instanceLayer = (() => {
  const richErrors = RichErrorService.layer;
  const api = apiLayer.pipe(
    Layer.provide([
      richErrors,
      GeoBlockService.layer,
      RevealedBalances.layer,
      WidgetTranslation.layer,
    ])
  );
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
    EarnTokenOffers.layer,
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
    richErrors,
    api,
    queries,
    GeoBlockService.layer,
    RevealedBalances.layer,
    WidgetPersistence.layer,
    DeepLinkCoordinator.layer,
    TrackEvent.layer.pipe(Layer.provideMerge(TrackingService.layer)),
    WidgetTranslation.layer,
    WidgetDomainEvents.layer,
    WalletClipboard.layer,
    WalletModal.layer,
    // The cache reads the Reactivity its queries' `reactivityKeys` listen on
    // where it is built; the service writers publish to the same one.
    queryCacheLayer.pipe(Layer.provideMerge(Reactivity.layer))
  );
})();

/**
 * The wallet of a Widget whose region the API refused (geo-blocking): none.
 * It never reports a state, so the pages offer no wallet controls, as the
 * old widget showed none; it finds no wallet for a command and no network
 * to enable. The Layout keeps working behind the geo-block notice.
 */
const noWallet = Layer.sync(WalletService, () => {
  const state = {
    connection: disconnectedNormalizedWalletState,
    ledger: disconnectedLedgerConnectorState,
  };
  const disconnected = (operation: WalletOwnerMismatchError["operation"]) =>
    Effect.fail(
      new WalletOwnerMismatchError({ operation, reason: "disconnected" })
    );
  return WalletService.of({
    addAccount: () => Effect.void,
    connect: () => Effect.void,
    connectHost: Effect.void,
    connectionAttempt: Effect.succeed({ _tag: "Idle" } as const),
    connectors: Stream.make([]),
    availability: Stream.make(new Map()),
    detectAvailability: Effect.void,
    connectionAttempts: Stream.make({ _tag: "Idle" } as const),
    enabledNetworks: new Set(),
    externalProviderChainsEnabled: Stream.make(true),
    logout: Effect.void,
    signMessage: () => disconnected("message"),
    signTypedData: () => disconnected("typed-data"),
    canSignPermit: Effect.succeed(false),
    signPermit: () => disconnected("typed-data"),
    signTransaction: () => disconnected("transaction"),
    state: Effect.succeed(state),
    states: Stream.never,
    switchAccount: () => Effect.void,
    selectNetwork: () => Effect.succeed(false),
    getEvmChain: () => undefined,
    getEvmClient: () =>
      Effect.fail(
        new WalletIntegrationError({
          message: "No wallet",
          operation: "evm-client",
        })
      ),
  });
});

/**
 * The wallet and the Transaction Workflow (spec §4, §5), built over the
 * instance's services once its Wallet Topology is known. Building the wallet
 * reads the enabled networks; it fails when the wallets cannot start, unless
 * the API refused the user's region: then the Widget goes on without a
 * wallet.
 */
export const walletLayer = (() => {
  const wallet = WalletService.defaultLayer.pipe(
    Layer.catchCause((cause) =>
      Layer.unwrap(
        GeoBlockService.use((geoBlock) =>
          geoBlock.states.pipe(
            Stream.take(1),
            Stream.runHead,
            Effect.flatMap((blocked) =>
              Option.exists(blocked, (state) => state !== false)
                ? Effect.succeed(noWallet)
                : Effect.failCause(cause)
            )
          )
        )
      )
    )
  );
  const evmRpc = EvmRpc.layer.pipe(Layer.provide(wallet));
  const zama = ZamaService.layer.pipe(Layer.provide(wallet));
  const requests = ExternalRequests.layer.pipe(
    Layer.provide([wallet, Layer.effect(PageVisibility, Query.Visibility)])
  );
  const workflows = TransactionWorkflowService.layer.pipe(
    Layer.provide([wallet, evmRpc, zama, requests])
  );
  return Layer.mergeAll(
    wallet,
    evmRpc,
    zama,
    requests,
    PendingExternalRequests.layer.pipe(Layer.provide(requests)),
    WalletChainSelection.layer.pipe(Layer.provide(wallet)),
    DirectTransactionLedgers.layer,
    workflows,
    TransactionExecutions.layer.pipe(Layer.provide(workflows))
  );
})();
