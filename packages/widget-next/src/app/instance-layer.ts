import { Effect, Layer, Option, Stream } from "effect";
import { Reactivity } from "effect/reactivity";
import { createClient } from "viem";
import { mainnet } from "viem/chains";
import { createConfig, http } from "wagmi";

import { apiLayer } from "#legacy/services/api/runtime.ts";
import { WidgetDomainEvents } from "#legacy/services/events/widget-domain-events.ts";
import { EvmRpc } from "#legacy/services/evm-rpc/evm-rpc.ts";
import { GeoBlockService } from "#legacy/services/geoblocking.ts";
import { WidgetPersistence } from "#legacy/services/persistence/widget-persistence.ts";
import { TrackingService } from "#legacy/services/tracking/tracking-service.ts";
import { TransactionWorkflowService } from "#legacy/services/transaction-workflow/transaction-workflow-service.ts";
import { omitEnsUniversalResolver } from "#legacy/services/wallet/default-wagmi-config.ts";
import { WalletChainSelection } from "#legacy/services/wallet/wallet-chain-selection.ts";
import { WalletClipboard } from "#legacy/services/wallet/wallet-clipboard.ts";
import type { Chain } from "#legacy/services/wallet/wallet-descriptors.ts";
import {
  WalletOwnerMismatchError,
  WalletSwitchError,
} from "#legacy/services/wallet/wallet-errors.ts";
import { WalletModal } from "#legacy/services/wallet/wallet-modal.ts";
import { WalletService } from "#legacy/services/wallet/wallet-service.ts";
import {
  disconnectedLedgerConnectorState,
  disconnectedNormalizedWalletState,
} from "#legacy/services/wallet/wallet-state.ts";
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
import { DeepLinkCoordinator } from "../services/navigation/deep-link-coordinator.ts";
import { TransactionExecutions } from "../services/transaction-workflow/transaction-executions.ts";
import { WidgetTranslation } from "../services/translation/widget-translation.ts";
import { walletSdkReleaseLayer } from "./wallet-sdk-release.ts";

/**
 * The services of one Widget Instance (spec §4), built once when it mounts:
 * configuration, query cache over the instance's Reactivity, persistence,
 * tracking (its host sink is `HostEvents`), translation, rich error,
 * geo-blocking, the API and the queries' fetchers. The element provides
 * the host-facing ones (`HostEvents`, `ExternalNavigation`). The old
 * package's services come through `#legacy/services`, over the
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
    DeepLinkCoordinator.layer,
    TrackEvent.layer.pipe(Layer.provideMerge(tracking)),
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
  const chains: [Chain, ...Chain[]] = [omitEnsUniversalResolver(mainnet)];
  const state = {
    connection: disconnectedNormalizedWalletState,
    ledger: disconnectedLedgerConnectorState,
  };
  const disconnected = (operation: WalletOwnerMismatchError["operation"]) =>
    Effect.fail(
      new WalletOwnerMismatchError({ operation, reason: "disconnected" })
    );
  return WalletService.of({
    addLedgerAccount: () => Effect.succeed({ _tag: "RejectedStale" } as const),
    connect: () => Effect.void,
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
    switchChain: ({ chainId }) =>
      Effect.fail(
        new WalletSwitchError({
          cause: "no wallet",
          operation: "chain",
          target: chainId,
        })
      ),
    wagmiConfig: createConfig({
      // Wagmi needs one chain; no connector uses it.
      chains,
      client: ({ chain }) => createClient({ chain, transport: http() }),
      connectors: [],
      multiInjectedProviderDiscovery: false,
      storage: null,
    }),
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
  const workflows = TransactionWorkflowService.layer.pipe(
    Layer.provide([wallet, evmRpc, zama])
  );
  return Layer.mergeAll(
    wallet,
    evmRpc,
    zama,
    WalletChainSelection.layer.pipe(Layer.provide(wallet)),
    workflows,
    TransactionExecutions.layer.pipe(Layer.provide(workflows)),
    walletSdkReleaseLayer.pipe(Layer.provide(wallet))
  );
})();
