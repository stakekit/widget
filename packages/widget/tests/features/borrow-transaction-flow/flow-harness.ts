/**
 * A Widget-like world for Plays of the Borrow flow (spec §5): the Borrow
 * entry's owner above the routes, the Borrow page on its routes drawing the
 * flow on Review, Steps and Complete, a Router, the page's reads answered at
 * once, and the real Transaction Workflow service over a wallet and Borrow
 * API each scenario scripts. A scenario may also draw the header's account
 * pill beside the page, and run under the Widget's own Router over a window
 * whose unloading it checks.
 */
import { Effect, Layer, Ref, Schema, Stream } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import {
  HtmlLocator,
  HtmlPlay,
  TestMediaQueries,
} from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { WidgetInstanceState } from "../../../src/app/widget-instance.ts";
import { Action } from "../../../src/domain/borrow/action.ts";
import type { BorrowAccountSnapshot } from "../../../src/domain/borrow/borrow-account-snapshot.ts";
import { TokenBalancesResponse } from "../../../src/domain/finance/models.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  BorrowFlow,
  BorrowFlowRoute,
} from "../../../src/features/borrow-transaction-flow/views.ts";
import { BorrowEntry } from "../../../src/features/borrow/borrow-entry/components/borrow-entry.ts";
import { BorrowEntryPage } from "../../../src/features/borrow/borrow-entry/components/borrow-page.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { WalletShareSchema } from "../../../src/features/wallet/components/wallet-key.ts";
import { WalletHeader, WalletKey } from "../../../src/features/wallet/views.ts";
import { BorrowIntegrations } from "../../../src/queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../src/queries/borrow-markets/borrow-markets.ts";
import { BorrowPositionData } from "../../../src/queries/borrow-positions/borrow-positions.ts";
import { GasTokenBalances } from "../../../src/queries/gas-token-balances/gas-token-balances.ts";
import { TokenBalances } from "../../../src/queries/token-balances/token-balances.ts";
import type { BorrowOperations } from "../../../src/services/api/operations.ts";
import { ApiRequestError } from "../../../src/services/api/resource-sources.ts";
import { WidgetConfigService } from "../../../src/services/config/widget-config.ts";
import { RichErrorService } from "../../../src/services/errors/rich-error-service.ts";
import { GeoBlockService } from "../../../src/services/geoblocking.ts";
import {
  HostWindow,
  WidgetHistory,
  widgetRouterLayer,
} from "../../../src/services/navigation/router.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../src/services/translation/widget-translation.ts";
import { WalletChainSelection } from "../../../src/services/wallet/wallet-chain-selection.ts";
import { WalletClipboard } from "../../../src/services/wallet/wallet-clipboard.ts";
import {
  type WalletOwnerMismatchError,
  WalletProposalPendingError,
  WalletRequestCancelledError,
} from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import type { NormalizedWalletState } from "../../../src/services/wallet/wallet-state.ts";
import type {
  WalletBroadcastResult,
  WalletSignTransactionInput,
} from "../../../src/services/wallet/wallet-transactions.ts";
import {
  makeBorrowIntegration,
  makeBorrowMarket,
  wethTokenAddress,
  readBorrowAccount,
  emptyBorrowAccount,
  borrowIntegrations,
} from "../../fixtures/borrow.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { queryTestLayer } from "../../support/queries.ts";
import { testRouterLayer } from "../../support/router.ts";
import {
  makeTransactionWorkflowKit,
  ownerWalletState,
} from "../../support/transaction-workflow.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import { actionDto, transaction } from "./fixtures.ts";

const wallet = connectedWallet();
/** The connected wallet's scope: Borrow on Ethereum. */
export const owner = new WalletScopeKey({
  address: wallet.address,
  network: wallet.network,
});

export const market = makeBorrowMarket();
const integration = makeBorrowIntegration();
const balances = Schema.decodeSync(TokenBalancesResponse)([
  {
    amount: "2",
    availableYields: [],
    token: {
      address: wethTokenAddress,
      decimals: 18,
      name: "Wrapped Ether",
      network: "ethereum",
      symbol: "WETH",
    },
  },
]);

/** The Borrow API's action for the borrow the page reviews, on Ethereum. */
export const createdAction = (
  overrides: Parameters<typeof actionDto>[0] = {}
) =>
  actionDto({
    address: wallet.address,
    integrationId: market.integrationId,
    rawArguments: { marketId: market.id },
    transactions: [
      transaction({
        address: wallet.address,
        chainId: "1",
        network: "ethereum",
      }),
    ],
    ...overrides,
  });

/** Shares `connection` as the connected wallet with the page and the flow. */
const testWallet = (connection: NormalizedWalletState) =>
  Component.define({
    name: "Wallet",
    model: WalletShareSchema,
    message: UiSchema.TaggedEnum({ Never: {} }),
    shares: {
      key: WalletKey,
      value: ({ model }) => model,
      schema: WalletShareSchema,
    },
  }).make({
    init: () => walletShare(connection),
    update: ($) => $.model,
  });

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: BorrowFlowRoute },
});

type AppState = Readonly<{ route: BorrowFlowRoute }>;
type AppPlay = HtmlPlay.HtmlPlay<
  AppState,
  typeof AppMessage.Type,
  never,
  AppState
>;

/**
 * The Borrow page under its entry's owner, on the Router's route, with the
 * header's account pill beside it when `accountPill`.
 */
const app = (accountPill: boolean) =>
  Html.component({
    name: "App",
    props: Schema.Struct({ route: BorrowFlowRoute }),
    model: Schema.Struct({ route: BorrowFlowRoute }),
    message: AppMessage,
  }).make({
    init: ($) => ({ route: $.props.route }),
    update: { ChangedRoute: (_, { route }) => ({ route }) },
    subscriptions: ({ model }) => [
      Router.subscription(BorrowFlowRoute, model.route, (route) =>
        AppMessage.ChangedRoute({ route })
      ),
    ],
    view: (h, { route }) =>
      h.div.children(
        accountPill &&
          WalletHeader(h, {
            controls: { network: false, account: true, disconnect: false },
            size: "sm",
          }),
        BorrowEntry(h, {
          key: "borrow-entry",
          // Another page (a market position) takes the Borrow page's place.
          view: () =>
            "marketId" in route.params
              ? h.p.children("Another page")
              : BorrowEntryPage(h, {
                  key: "borrow-page",
                  props: { flow: route._tag === "Borrow" ? null : route },
                }),
        }),
        // A market position's page draws its own flow.
        "marketId" in route.params &&
          route._tag !== "BorrowPosition" &&
          BorrowFlow(h, { key: "position-flow", props: { route, owner } })
      ),
  });

const answering = <A>(value: A) => Effect.succeed(() => Effect.succeed(value));

/** The reads the Borrow page and Complete make, answered at once. */
const queriesOf = (account: BorrowAccountSnapshot | undefined) =>
  queryTestLayer(
    Layer.mergeAll(
      BorrowMarkets.toLayer(answering({ items: [market], rejected: [] })),
      BorrowIntegrations.toLayer(answering(borrowIntegrations(integration))),
      BorrowPositionData.toLayer(
        answering([
          readBorrowAccount(account ?? emptyBorrowAccount(), integration),
        ])
      ),
      TokenBalances.toLayer(answering(balances)),
      GasTokenBalances.toLayer(answering([]))
    )
  );

type WalletAnswer = Effect.Effect<
  WalletBroadcastResult,
  | WalletOwnerMismatchError
  | WalletProposalPendingError
  | WalletRequestCancelledError
>;

/** The wallet broadcasts the transaction it signed. */
export const broadcast: WalletAnswer = Effect.succeed({
  broadcasted: true,
  signedTx:
    "0x1111111111111111111111111111111111111111111111111111111111111111" as never,
});

export const cancelled: WalletAnswer = Effect.fail(
  new WalletRequestCancelledError({ operation: "transaction" })
);

/** The Safe's owners have not approved the proposal when polling ends. */
export const proposed: WalletAnswer = Effect.fail(
  new WalletProposalPendingError({ proposalId: "safe-1" })
);

export type BorrowApiScript = Readonly<{
  /** What creating the action answers, each time. */
  executeAction?: BorrowOperations["Service"]["executeAction"];
  /**
   * The action's state each time it is read once a transaction is sent, in
   * turn, the last one repeating; it succeeds by default.
   */
  progress?: ReadonlyArray<Action>;
  /** What advancing the action to its next step answers. */
  stepAction?: BorrowOperations["Service"]["stepAction"];
  /** The first submission of a sent transaction's hash fails. */
  failFirstSubmit?: boolean;
}>;

export type ScenarioOptions = Readonly<{
  /** The connected wallet the page and the flow are shown; the mock connector's by default. */
  connection?: NormalizedWalletState;
  /** The wallet's account at the market's integration; none by default. */
  account?: BorrowAccountSnapshot;
  /** Draws the header's account pill beside the page. */
  accountPill?: boolean;
  /**
   * Runs under the Widget's own Router (`widgetRouterLayer`) on this window,
   * which a scenario dispatches `beforeunload` on; a memory Router otherwise.
   */
  hostWindow?: EventTarget;
}>;

/**
 * Runs `body` with the Borrow page on `/borrow` under the real Transaction
 * Workflow service: the wallet answers each signature with the next of
 * `answers` (broadcasting once they run out); the API creates the action,
 * reports its `progress`, advances it by `stepAction`, and confirms what is
 * sent.
 * Records the actions created, the wallet's requests, the hashes submitted,
 * the workflows started, the disconnects and what was tracked.
 */
export const scenario = <A, E, R>(
  answers: ReadonlyArray<WalletAnswer>,
  api: BorrowApiScript,
  body: (
    world: Readonly<{
      play: AppPlay;
      /** The memory Router's history; unused under the Widget's own Router. */
      history: Router.History & {
        readonly entries: () => ReadonlyArray<string>;
        readonly index: () => number;
      };
      created: Effect.Effect<number>;
      requests: Effect.Effect<ReadonlyArray<string>>;
      /** How many signed transactions' hashes were submitted. */
      submitted: Effect.Effect<number>;
      started: Effect.Effect<number>;
      ended: Effect.Effect<number>;
      tracked: Effect.Effect<ReadonlyArray<string>>;
      /** Hashes registered after the flow let go of them (Held Hashes). */
      heldHashes: Effect.Effect<ReadonlyArray<string>>;
      /** How many times the wallet was disconnected. */
      logouts: Effect.Effect<number>;
    }>
  ) => Effect.Effect<A, E, R>,
  options: ScenarioOptions = {}
) =>
  Effect.gen(function* () {
    const queued = yield* Ref.make(answers);
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);
    const created = yield* Ref.make(0);
    const submissions = yield* Ref.make(0);
    const heldHashes = yield* Ref.make<ReadonlyArray<string>>([]);
    const logouts = yield* Ref.make(0);
    const progress = yield* Ref.make(api.progress ?? []);
    const kit = yield* makeTransactionWorkflowKit({
      wallet: ownerWalletState(owner),
      signing: {
        signTransaction: (input: WalletSignTransactionInput) =>
          Ref.update(requests, (ids) => [...ids, input.txMeta.txId]).pipe(
            Effect.andThen(
              Ref.modify(queued, ([next, ...rest]) => [next ?? broadcast, rest])
            ),
            Effect.flatten
          ),
        logout: Ref.update(logouts, (count) => count + 1),
      },
      borrow: {
        executeAction: (command) =>
          Ref.update(created, (count) => count + 1).pipe(
            Effect.andThen(
              api.executeAction?.(command) ??
                Effect.succeed(Schema.decodeSync(Action)(createdAction()))
            )
          ),
        submitTransaction: () =>
          Ref.updateAndGet(submissions, (count) => count + 1).pipe(
            Effect.flatMap((count) =>
              api.failFirstSubmit === true && count === 1
                ? Effect.fail(
                    new ApiRequestError({
                      cause: new Error("Submission rejected"),
                      failure: { _tag: "Unreachable" },
                      operation: "borrow-transaction-submit",
                    })
                  )
                : Effect.succeed({
                    link: "https://etherscan.io/tx/0x111",
                    status: "BROADCASTED",
                    transactionHash: null,
                  } as never)
            )
          ),
        submitTransactionInBackground: ({ command }) =>
          Ref.update(heldHashes, (hashes) => [
            ...hashes,
            String(command.transactionHash),
          ]).pipe(
            Effect.as({
              link: null,
              status: "BROADCASTED",
              transactionHash: null,
            } as never)
          ),
        // Each read answers the next state, the last one repeating.
        getAction: () =>
          Ref.modify(progress, (all) => [
            all[0] ??
              Schema.decodeSync(Action)(
                createdAction({
                  status: "SUCCESS",
                  transactions: [
                    transaction({
                      address: wallet.address,
                      chainId: "1",
                      network: "ethereum",
                      status: "CONFIRMED",
                    }),
                  ],
                })
              ),
            all.length > 1 ? all.slice(1) : all,
          ]),
        ...(api.stepAction === undefined ? {} : { stepAction: api.stepAction }),
      },
    });
    const history = Router.memoryHistory("/borrow");
    const seed = yield* instanceSeed({
      apiKey: "key",
      borrowEnabled: true,
      layout: "dashboard",
    });
    const translator = standaloneTranslator();
    const root = Component.provide(
      Component.provide(app(options.accountPill === true), [
        { provider: WidgetInstanceState, props: () => ({ seed, translator }) },
        testWallet(options.connection ?? wallet),
      ]),
      Layer.mergeAll(
        Layer.succeed(WidgetConfigService, seed.service),
        Layer.succeed(
          WidgetTranslation,
          WidgetTranslation.of({ translators: Stream.make(translator) })
        ),
        GeoBlockService.layer
      )
    );
    const router =
      options.hostWindow === undefined
        ? testRouterLayer({ routes: BorrowFlowRoute, history })
        : widgetRouterLayer({
            routes: BorrowFlowRoute,
            urlOf: (url) => url,
          }).pipe(
            Layer.provide([
              Layer.succeed(HostWindow, options.hostWindow as Window),
              WidgetHistory.layer("/borrow"),
            ])
          );
    const services = Layer.mergeAll(
      router,
      queriesOf(options.account),
      TransactionExecutions.layer,
      RichErrorService.layer,
      TrackEvent.layer,
      WalletChainSelection.layer.pipe(Layer.provideMerge(WalletModal.layer)),
      Layer.succeed(
        WalletClipboard,
        WalletClipboard.of({ copyAddress: () => Effect.void })
      ),
      TestMediaQueries.layer
    ).pipe(Layer.provideMerge(kit.layer), Layer.provideMerge(TestHost.layer()));
    const workflows = (
      tag: "TransactionWorkflowStarted" | "TransactionWorkflowEnded"
    ) =>
      Effect.map(
        kit.published,
        (events) => events.filter((event) => event._tag === tag).length
      );
    return yield* Effect.gen(function* () {
      const play = yield* HtmlPlay.make(root, Router.props(BorrowFlowRoute));
      return yield* body({
        play,
        history,
        created: Ref.get(created),
        requests: Ref.get(requests),
        submitted: Ref.get(submissions),
        started: workflows("TransactionWorkflowStarted"),
        ended: workflows("TransactionWorkflowEnded"),
        tracked: Effect.map(kit.tracked, (events) =>
          events.map(({ event }) => event)
        ),
        heldHashes: Ref.get(heldHashes),
        logouts: Ref.get(logouts),
      });
    }).pipe(Effect.provide(services));
  }).pipe(Effect.scoped);

export const borrowAmount = HtmlLocator.role("textbox", { name: "Borrow" });
export const collateralAmount = HtmlLocator.role("textbox", {
  name: "Collateral",
});
export const reviewBorrow = HtmlLocator.role("button", {
  name: "Review borrow",
});
/** The form's button once its amounts are spent or cleared. */
export const enterAmounts = HtmlLocator.role("button", {
  name: "Enter amounts",
});
export const confirm = HtmlLocator.role("button", { name: "Confirm" });
export const steps = Locator.testId("borrow-steps");
export const complete = Locator.testId("borrow-complete");
