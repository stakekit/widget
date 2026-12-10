/**
 * A Widget-like world for Plays of the Borrow flow (spec §5): the Borrow
 * entry's owner above the routes, the Borrow page on its routes drawing the
 * flow on Review, Steps and Complete, a memory Router, the page's reads
 * answered at once, and the real Transaction Workflow service over a wallet
 * and Borrow API each scenario scripts.
 */
import { Effect, Layer, Ref, Schema, Stream } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Action } from "#legacy/domain/borrow/action.ts";
import { TokenBalancesResponse } from "#legacy/domain/finance/models.ts";
import { WalletScopeKey } from "#legacy/domain/wallet/wallet-scope.ts";
import type { BorrowOperations } from "#legacy/services/api/operations.ts";
import { ApiRequestError } from "#legacy/services/api/resource-sources.ts";
import { GeoBlockService } from "#legacy/services/geoblocking.ts";
import { WalletChainSelection } from "#legacy/services/wallet/wallet-chain-selection.ts";
import { WalletRequestCancelledError } from "#legacy/services/wallet/wallet-errors.ts";
import { WalletModal } from "#legacy/services/wallet/wallet-modal.ts";
import type {
  WalletBroadcastResult,
  WalletSignTransactionInput,
} from "#legacy/services/wallet/wallet-transactions.ts";

import { WidgetInstanceState } from "../../../src/app/widget-instance.ts";
import { BorrowFlowRoute } from "../../../src/features/borrow-transaction-flow/components/borrow-flow.ts";
import { BorrowEntry } from "../../../src/features/borrow/borrow-entry/components/borrow-entry.ts";
import { BorrowPage } from "../../../src/features/borrow/borrow-entry/components/borrow.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { WalletShareSchema } from "../../../src/features/wallet/components/wallet-key.ts";
import { WalletKey } from "../../../src/features/wallet/views.ts";
import { BorrowIntegrations } from "../../../src/queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../src/queries/borrow-markets/borrow-markets.ts";
import { BorrowPositionData } from "../../../src/queries/borrow-positions/borrow-positions.ts";
import { TokenBalances } from "../../../src/queries/token-balances/token-balances.ts";
import { WidgetConfigService } from "../../../src/services/config/widget-config.ts";
import { RichErrorService } from "../../../src/services/errors/rich-error-service.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../src/services/translation/widget-translation.ts";
import {
  makeBorrowIntegration,
  makeBorrowMarket,
  wethTokenAddress,
} from "../../fixtures/borrow.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { queryTestLayer } from "../../support/queries.ts";
import {
  makeTransactionWorkflowKit,
  ownerWalletState,
} from "../../support/transaction-workflow.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import { actionDto, transaction } from "./fixtures.ts";

const wallet = connectedWallet();
/** The connected wallet's scope: Borrow on Ethereum. */
const owner = new WalletScopeKey({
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

/** Shares a connected wallet with the page and the flow. */
const TestWallet = Component.define({
  name: "Wallet",
  model: WalletShareSchema,
  message: UiSchema.TaggedEnum({ Never: {} }),
  shares: {
    key: WalletKey,
    value: ({ model }) => model,
    schema: WalletShareSchema,
  },
}).make({
  init: () => walletShare(wallet),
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

/** The Borrow page under its entry's owner, on the Router's route. */
const App = Html.component({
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
  // Another page (a market position) takes the Borrow page's place.
  view: (h, { route }) =>
    BorrowEntry(h, {
      key: "borrow-entry",
      view: () =>
        route._tag === "BorrowPosition"
          ? h.p.children("Another page")
          : BorrowPage(h, route._tag === "Borrow" ? null : route),
    }),
});

const answering = <A>(value: A) => Effect.succeed(() => Effect.succeed(value));

/** The reads the Borrow page and Complete make, answered at once. */
const queries = queryTestLayer(
  Layer.mergeAll(
    BorrowMarkets.toLayer(answering([market])),
    BorrowIntegrations.toLayer(answering([integration])),
    BorrowPositionData.toLayer(answering([])),
    TokenBalances.toLayer(answering(balances))
  )
);

type WalletAnswer = Effect.Effect<
  WalletBroadcastResult,
  WalletRequestCancelledError
>;

/** The wallet broadcasts the transaction it signed. */
const broadcast: WalletAnswer = Effect.succeed({
  broadcasted: true,
  signedTx:
    "0x1111111111111111111111111111111111111111111111111111111111111111" as never,
});

export const cancelled: WalletAnswer = Effect.fail(
  new WalletRequestCancelledError({ operation: "transaction" })
);

export type BorrowApiScript = Readonly<{
  /** What creating the action answers, each time. */
  executeAction?: BorrowOperations["Service"]["executeAction"];
  /** The action's state once its transaction is sent. */
  settled?: Action;
  /** The first submission of a sent transaction's hash fails. */
  failFirstSubmit?: boolean;
}>;

/**
 * Runs `body` with the Borrow page on `/borrow` under the real Transaction
 * Workflow service: the wallet answers each signature with the next of
 * `answers` (broadcasting once they run out); the API creates the action
 * and confirms what is sent. Records the actions created, the wallet's
 * requests, the workflows started and what was tracked.
 */
export const scenario = <A, E, R>(
  answers: ReadonlyArray<WalletAnswer>,
  api: BorrowApiScript,
  body: (
    world: Readonly<{
      play: AppPlay;
      history: Router.History & {
        readonly entries: () => ReadonlyArray<string>;
      };
      created: Effect.Effect<number>;
      requests: Effect.Effect<ReadonlyArray<string>>;
      started: Effect.Effect<number>;
      tracked: Effect.Effect<ReadonlyArray<string>>;
      /** Hashes registered after the flow let go of them (Held Hashes). */
      heldHashes: Effect.Effect<ReadonlyArray<string>>;
    }>
  ) => Effect.Effect<A, E, R>
) =>
  Effect.gen(function* () {
    const queued = yield* Ref.make(answers);
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);
    const created = yield* Ref.make(0);
    const submissions = yield* Ref.make(0);
    const heldHashes = yield* Ref.make<ReadonlyArray<string>>([]);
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
        getAction: () =>
          Effect.succeed(
            api.settled ??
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
              )
          ),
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
      Component.provide(App, [
        { provider: WidgetInstanceState, props: () => ({ seed, translator }) },
        TestWallet,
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
    const services = Layer.mergeAll(
      Router.memory({ routes: BorrowFlowRoute, history, restore: false }),
      queries,
      TransactionExecutions.layer,
      RichErrorService.layer,
      TrackEvent.layer,
      WalletChainSelection.layer.pipe(Layer.provideMerge(WalletModal.layer))
    ).pipe(Layer.provideMerge(kit.layer), Layer.provideMerge(TestHost.layer()));
    return yield* Effect.gen(function* () {
      const play = yield* HtmlPlay.make(root, Router.props(BorrowFlowRoute));
      return yield* body({
        play,
        history,
        created: Ref.get(created),
        requests: Ref.get(requests),
        started: Effect.map(
          kit.published,
          (events) =>
            events.filter(
              (event) => event._tag === "TransactionWorkflowStarted"
            ).length
        ),
        tracked: Effect.map(kit.tracked, (events) =>
          events.map(({ event }) => event)
        ),
        heldHashes: Ref.get(heldHashes),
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
