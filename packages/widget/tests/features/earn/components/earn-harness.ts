/**
 * The Earn page for Plays: the real page under its entry's owner, reading
 * what `reads` answers, which a scenario may change while the page is open.
 */
import { Effect, Layer, Option, Schema, Stream } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import {
  HtmlLocator,
  HtmlPlay,
  TestMediaQueries,
} from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { WidgetInstanceState } from "../../../../src/app/widget-instance.ts";
import type { KycStatus } from "../../../../src/domain/earn/kyc.ts";
import type { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import type { EarnYield } from "../../../../src/domain/earn/yield-schema.ts";
import type { YieldId } from "../../../../src/domain/identity/identifiers.ts";
import type { Token } from "../../../../src/domain/token/token.ts";
import type { WalletNetwork } from "../../../../src/domain/wallet/network.ts";
import { CampaignDetailsRequest } from "../../../../src/features/campaigns/pages.ts";
import { EarnEntry } from "../../../../src/features/earn/components/earn-entry.ts";
import { EarnPageNoDeps } from "../../../../src/features/earn/components/earn-page.ts";
import { RetryEarn } from "../../../../src/features/earn/components/earn-reconciliation.ts";
import {
  CheckKycStatus,
  KycVerifications,
} from "../../../../src/features/kyc/pages.ts";
import {
  CompletedMountAnimationStep,
  MountAnimationKey,
  MountAnimationShare,
} from "../../../../src/features/mount-animation/index.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { RetryValidatorReads } from "../../../../src/features/validator-selection/views.ts";
import { WalletShareSchema } from "../../../../src/features/wallet/components/wallet-key.ts";
import type { WalletShare } from "../../../../src/features/wallet/index.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import {
  ApproachedPage,
  PageIntentKey,
} from "../../../../src/features/widget-shell/index.ts";
import { ConfidentialEntryBalance } from "../../../../src/features/yield-entry/components/confidential-entry-balance.ts";
import { YieldFlowRoute } from "../../../../src/features/yield-transaction-flow/views.ts";
import { ActionSimulation } from "../../../../src/queries/action-simulation/action-simulation.ts";
import { WalletCampaignRewards } from "../../../../src/queries/campaign-rewards/campaign-rewards.ts";
import type { ApiReadError } from "../../../../src/queries/conventions.ts";
import {
  EarnTokenCatalog,
  EarnTokenOffers,
} from "../../../../src/queries/earn-token-catalog/earn-token-catalog.ts";
import { ProjectCampaigns } from "../../../../src/queries/project-campaigns/project-campaigns.ts";
import { RevealedValues } from "../../../../src/queries/revealed-balances/revealed-balances.ts";
import { TokenBalances } from "../../../../src/queries/token-balances/token-balances.ts";
import { TokenPrices } from "../../../../src/queries/token-prices/token-prices.ts";
import {
  PreferredValidators,
  Validators,
  ValidatorsAtAddresses,
} from "../../../../src/queries/validator-directory/validator-directory.ts";
import { YieldDirectory } from "../../../../src/queries/yield-directory/yield-directory.ts";
import {
  YieldKycStatus,
  YieldRewardRateHistory,
  YieldTvlHistory,
} from "../../../../src/queries/yield-insights/yield-insights.ts";
import { YieldOpportunity } from "../../../../src/queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../../src/queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../../src/queries/yield-provider/yield-provider.ts";
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import { WidgetConfigService } from "../../../../src/services/config/widget-config.ts";
import { WidgetDomainEvents } from "../../../../src/services/events/widget-domain-events.ts";
import { GeoBlockService } from "../../../../src/services/geoblocking.ts";
import { ExternalNavigation } from "../../../../src/services/navigation/external-navigation.ts";
import { TrackingService } from "../../../../src/services/tracking/tracking-service.ts";
import { TransactionWorkflowService } from "../../../../src/services/transaction-workflow/transaction-workflow-service.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../../src/services/translation/widget-translation.ts";
import { WalletChainSelection } from "../../../../src/services/wallet/wallet-chain-selection.ts";
import { WalletModal } from "../../../../src/services/wallet/wallet-modal.ts";
import { WalletService } from "../../../../src/services/wallet/wallet-service.ts";
import { disconnectedLedgerConnectorState } from "../../../../src/services/wallet/wallet-state.ts";
import { DisplayPreferences } from "../../../../src/ui/composition.ts";
import {
  catalogOf,
  pricesOf,
  scanOf,
  type BalanceInput,
} from "../../../support/earn-reads.ts";
import { instanceSeed, plainConnect } from "../../../support/instance-seed.ts";
import { queryTestLayer } from "../../../support/queries.ts";
import { testRouterLayer } from "../../../support/router.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

type Read<A> = Effect.Effect<A, ApiReadError>;

type ValidatorPage = Readonly<{
  items: ReadonlyArray<EarnValidator>;
  /** Whether another page follows. */
  more: boolean;
}>;

/** What the API answers now; a scenario reassigns a field to change it. */
export type EarnReads = {
  /** The yields of the Earn Catalog. */
  catalog: Read<ReadonlyArray<EarnYield>>;
  /** The tokens that list them; by default each yield's own. */
  tokens?: typeof EarnTokenCatalog.success.Type;
  /** The wallet's token scan. */
  balances: Read<ReadonlyArray<BalanceInput>>;
  /** A yield's Preferred Validators; none by default. */
  preferred?: (yieldId: YieldId) => Read<ReadonlyArray<EarnValidator>>;
  /** The validators at the addresses the host names; none by default. */
  named?: Read<ReadonlyArray<EarnValidator>>;
  /** A page of the validators a yield's search finds; none by default. */
  search?: (page: number, yieldId: YieldId) => Read<ValidatorPage>;
  /** The wallet's identity verification; never answered by default. */
  kyc?: Read<KycStatus>;
  /** USD prices by token symbol. */
  prices: Readonly<Record<string, number>>;
  /** The wallet's positions; none by default. */
  positions?: ReturnType<typeof walletPositions>;
  /** How revealing a confidential token's balance ends. */
  reveal?: (token: Token) => Effect.Effect<"revealed" | "declined">;
};

const Shares = (wallet: WalletShare) =>
  [
    Component.define({
      name: "Wallet",
      model: WalletShareSchema,
      message: UiSchema.TaggedEnum({ Never: {} }),
      shares: {
        key: WalletKey,
        value: ({ model }) => model,
        schema: WalletShareSchema,
      },
    }).make({ init: () => wallet, update: ($) => $.model }),
    Component.define({
      name: "MountAnimation",
      model: MountAnimationShare,
      message: CompletedMountAnimationStep,
      shares: {
        key: MountAnimationKey,
        value: ({ model }) => model,
        schema: MountAnimationShare,
        receives: ["CompletedMountAnimationStep"],
      },
    }).make({
      init: () => ({ finished: true, revealReady: true }),
      update: ($) => $.model,
    }),
    Component.define({
      name: "PageIntents",
      model: Schema.Null,
      message: ApproachedPage,
      shares: {
        key: PageIntentKey,
        value: () => null,
        schema: Schema.Null,
        receives: ["ApproachedPage"],
      },
    }).make({ init: () => null, update: ($) => $.model }),
    KycVerifications,
  ] as const;

const AppMessage = UiSchema.TaggedEnum({ Reopened: {} });

const App = (arrangement: "stacked" | "split", reads: EarnReads) => {
  const Page = Component.provide(EarnPageNoDeps, [
    RetryEarn.layer,
    RetryValidatorReads.layer,
    ConfidentialEntryBalance.toLayer(
      Effect.succeed(
        ({ token }) =>
          reads.reveal?.(token) ?? Effect.die("no confidential balance")
      )
    ),
  ]);
  return Html.component({
    name: "App",
    model: Schema.Struct({ visit: Schema.Number }),
    message: AppMessage,
  }).make({
    init: () => ({ visit: 0 }),
    update: ($) => ({ visit: $.model.visit + 1 }),
    view: (h, { visit }) =>
      EarnEntry(h, {
        key: "earn-entry",
        view: () =>
          CampaignDetailsRequest(h, {
            key: "campaign-details",
            view: () =>
              h.div(
                h.button
                  .on("click", AppMessage.Reopened())
                  .children("Leave Earn and return"),
                Page(h, {
                  key: `earn:${visit}`,
                  props: { arrangement, category: null },
                })
              ),
          }),
      }),
  });
};

const answering = <A>(value: A) => Effect.succeed(() => Effect.succeed(value));

const queriesOf = (reads: EarnReads) =>
  Layer.mergeAll(
    EarnTokenCatalog.toLayer(
      Effect.succeed(() =>
        Effect.map(reads.catalog, (yields) => reads.tokens ?? catalogOf(yields))
      )
    ),
    EarnTokenOffers.toLayer(answering([])),
    YieldDirectory.toLayer(
      Effect.succeed(({ yieldIds }) =>
        Effect.map(reads.catalog, (yields) => ({
          items: yields.filter(({ id }) => yieldIds.includes(id)),
          missingYieldIds: [],
        }))
      )
    ),
    TokenBalances.toLayer(
      Effect.succeed(() => Effect.map(reads.balances, scanOf))
    ),
    TokenPrices.toLayer(
      Effect.succeed(({ tokenList }) =>
        Effect.sync(() => pricesOf(reads.prices, tokenList as Array<Token>))
      )
    ),
    YieldPositions.toLayer(
      Effect.succeed(() =>
        Effect.sync(() => reads.positions ?? walletPositions([]))
      )
    ),
    YieldProviders.toLayer(answering(new Map())),
    ProjectCampaigns.toLayer(answering([])),
    PreferredValidators.toLayer(
      Effect.succeed(({ yieldId }) =>
        Effect.suspend(() => reads.preferred?.(yieldId) ?? Effect.succeed([]))
      )
    ),
    Validators.toLayer(
      Effect.succeed(({ search, yieldId }, cursor) => {
        if (search === null || reads.search === undefined) {
          return Effect.succeed({ yieldId, items: [], next: null });
        }
        const page = Option.getOrNull(cursor)?.name ?? 0;
        return Effect.map(reads.search(page, yieldId), ({ items, more }) => ({
          yieldId,
          items,
          next: more ? { list: null, name: page + 1, address: null } : null,
        }));
      })
    ),
    ValidatorsAtAddresses.toLayer(
      Effect.succeed(() =>
        Effect.suspend(() => reads.named ?? Effect.succeed([]))
      )
    ),
    WalletCampaignRewards.toLayer(Effect.succeed(() => Effect.never)),
    YieldKycStatus.toLayer(
      Effect.succeed(() => Effect.suspend(() => reads.kyc ?? Effect.never))
    ),
    YieldOpportunity.toLayer(Effect.succeed(() => Effect.never)),
    YieldRewardRateHistory.toLayer(Effect.succeed(() => Effect.never)),
    YieldTvlHistory.toLayer(Effect.succeed(() => Effect.never)),
    ActionSimulation.toLayer(Effect.succeed(() => Effect.never)),
    RevealedValues.toLayer(Effect.succeed(() => Stream.never))
  );

/**
 * Opens Earn for `host` and `wallet`, a connected one by default, over
 * `reads`. `selected` lists the networks chosen in a picker, which the
 * wallet never confirms.
 */
export const earnPlay = <A, E, R>(
  reads: EarnReads,
  body: (
    world: Readonly<{
      play: EarnPlay;
      selected: ReadonlyArray<string | number>;
    }>
  ) => Effect.Effect<A, E, R>,
  {
    arrangement = "stacked",
    host = {},
    href,
    wallet = walletShare(connectedWallet()),
  }: Readonly<{
    arrangement?: "stacked" | "split";
    host?: Omit<HostInput, "apiKey">;
    /** The page's address, whose link Earn opens. */
    href?: string;
    wallet?: WalletShare;
  }> = {}
) =>
  Effect.gen(function* () {
    const selected: Array<string | number> = [];
    const state = {
      connection: wallet.connection,
      ledger: disconnectedLedgerConnectorState,
    };
    const wallets = Layer.mock(WalletService, {
      enabledNetworks: new Set<WalletNetwork>(),
      getEvmChain: () => undefined,
      state: Effect.succeed(state),
      states: Stream.concat(Stream.make(state), Stream.never),
      selectNetwork: ({ chainId }) =>
        Effect.sync(() => selected.push(chainId)).pipe(
          Effect.andThen(Effect.never)
        ),
    });
    const tracking = Layer.mock(TrackingService, {
      trackEvent: () => Effect.void,
      trackPageView: () => Effect.void,
    });
    // Earn only listens for workflows and links out; no scenario does either.
    const unused = Layer.mergeAll(
      Layer.mock(ExternalNavigation, {}),
      Layer.mock(TransactionWorkflowService, {
        leaveGuarded: Stream.make(false),
      })
    );
    return yield* openPage(App(arrangement, reads), host, wallet, href).pipe(
      Effect.flatMap((play) => body({ play, selected })),
      Effect.provide(
        Layer.mergeAll(
          testRouterLayer({
            routes: YieldFlowRoute,
            history: Router.memoryHistory("/"),
          }),
          queryTestLayer(queriesOf(reads)),
          WidgetDomainEvents.layer,
          TrackEvent.layer,
          WalletChainSelection.layer.pipe(
            Layer.provideMerge(WalletModal.layer)
          ),
          TestMediaQueries.layer
        ).pipe(
          Layer.provideMerge(Layer.mergeAll(wallets, tracking, unused)),
          Layer.provideMerge(TestHost.layer())
        )
      )
    );
  }).pipe(Effect.scoped);

const openPage = Effect.fn("openPage")(function* (
  app: ReturnType<typeof App>,
  host: Omit<HostInput, "apiKey">,
  wallet: WalletShare,
  href: string | undefined
) {
  const seed = yield* instanceSeed(
    { apiKey: "key", ...host },
    { ...plainConnect, ...(href === undefined ? {} : { href }) }
  );
  const translator = standaloneTranslator();
  return yield* HtmlPlay.make(
    Component.provide(
      Component.provide(app, [
        { provider: WidgetInstanceState, props: () => ({ seed, translator }) },
        ...Shares(wallet),
        DisplayPreferences,
      ]),
      Layer.mergeAll(
        Layer.succeed(WidgetConfigService, seed.service),
        CheckKycStatus.layer,
        Layer.succeed(
          WidgetTranslation,
          WidgetTranslation.of({ translators: Stream.make(translator) })
        ),
        GeoBlockService.layer
      )
    ),
    {}
  );
});

export type EarnPlay = Effect.Success<ReturnType<typeof openPage>>;

export const amountInput = Locator.testId("number-input");
export const amountSection = Locator.testId("stake-token-section");
export const button = (name: string) => HtmlLocator.role("button", { name });
/** The button, only while it can be pressed. */
export const enabledButton = (name: string) =>
  Locator.and(button(name), Locator.not(Locator.attr("disabled")));
