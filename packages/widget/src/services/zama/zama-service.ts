import { Context, Effect, Exit, Fiber, FiberSet, Layer, Stream } from "effect";
import { FetchHttpClient } from "effect/http";

import type { DirectTransaction } from "../../domain/action/direct-transaction.ts";
import { ConfidentialTokenBalanceKey } from "../../domain/earn/confidential-balance.ts";
import type {
  ConfidentialChainId,
  ConfidentialConversion,
} from "../../domain/earn/confidential.ts";
import type {
  ContractAddress,
  WalletAddress,
} from "../../domain/identity/identifiers.ts";
import type { Network } from "../../domain/network/network.ts";
import type { Token } from "../../domain/token/token.ts";
import { WidgetDomainEvents } from "../events/widget-domain-events.ts";
import { WalletService } from "../wallet/wallet-service.ts";
import type { ConfidentialPreparationApi } from "./confidential-preparation.ts";
import { makeConfidentialPreparation } from "./internal/action-preparation.ts";
import {
  countMissingOperatorGrants,
  planConversion,
} from "./internal/confidential-contracts.ts";
import { type HandleInput, makeZamaSdk } from "./internal/sdk.ts";
import { accountChanged, type ZamaError } from "./internal/zama-error.ts";
import { RevealedBalances } from "./revealed-balances.ts";

export { isAccountChange } from "./internal/zama-error.ts";

type ZamaServiceApi = ConfidentialPreparationApi &
  Readonly<{
    /**
     * The approve and wrap that turn `amount` of the underlying token into its
     * confidential wrapper, by the owner's current allowance.
     */
    readonly planConversion: (input: {
      readonly amount: bigint;
      readonly conversion: ConfidentialConversion;
      readonly network: Network;
      readonly owner: WalletAddress;
    }) => Effect.Effect<ReadonlyArray<DirectTransaction>>;
    /**
     * How many of `tokens` the owner has not yet made `operator` an operator
     * on; a grant whose status cannot be read counts as missing.
     */
    readonly countMissingOperatorGrants: (input: {
      readonly chainId: ConfidentialChainId;
      readonly operator: ContractAddress;
      readonly owner: WalletAddress;
      readonly tokens: ReadonlyArray<ContractAddress>;
    }) => Effect.Effect<number>;
    readonly revealHandles: (input: {
      readonly chainId: ConfidentialChainId;
      readonly handles: ReadonlyArray<HandleInput>;
      readonly owner: WalletAddress;
    }) => Effect.Effect<void, ZamaError>;
    readonly revealTokenBalance: (input: {
      readonly chainId: ConfidentialChainId;
      readonly owner: WalletAddress;
      readonly token: Token;
    }) => Effect.Effect<bigint, ZamaError>;
  }>;

const logRevealFailure = <A, R>(effect: Effect.Effect<A, ZamaError, R>) =>
  effect.pipe(
    Effect.tapError((error) =>
      Effect.logError("Zama reveal failed").pipe(
        Effect.annotateLogs({ cause: error.cause, operation: error.operation })
      )
    )
  );

const makeZamaService = Effect.fn("makeZamaService")(function* () {
  const wallet = yield* WalletService;
  const values = yield* RevealedBalances;
  const events = yield* WidgetDomainEvents;

  const sdk = yield* makeZamaSdk;
  const accountWork = yield* FiberSet.make<unknown, ZamaError>();

  /**
   * Runs `effect`, storing what it revealed included, only for as long as the
   * wallet keeps its account.
   */
  const whileAccount = <A>(
    effect: Effect.Effect<A, ZamaError>
  ): Effect.Effect<A, ZamaError> =>
    Effect.gen(function* () {
      const work = yield* FiberSet.run(accountWork, effect);
      const exit = yield* Fiber.await(work).pipe(
        Effect.onInterrupt(() => Fiber.interrupt(work))
      );
      return yield* Exit.hasInterrupts(exit)
        ? Effect.fail(accountChanged())
        : exit;
    });

  // The work ends before the values are cleared, so none is stored after.
  const forgetAccount = sdk.forget.pipe(
    Effect.andThen(FiberSet.clear(accountWork)),
    Effect.andThen(values.clear)
  );
  yield* Effect.addFinalizer(() => forgetAccount);

  // Cleartexts, keys and permits belong to one account.
  yield* Stream.concat(
    Stream.succeed((yield* wallet.state).connection.address),
    wallet.states.pipe(Stream.map((state) => state.connection.address))
  ).pipe(
    Stream.map((address) => address?.toLowerCase() ?? null),
    Stream.changes,
    Stream.drop(1),
    Stream.runForEach(() => forgetAccount),
    Effect.forkScoped
  );

  // A revealed balance is stale once a Yield workflow or an External
  // Transaction Request, which only Yield Actions have, may have moved funds.
  yield* events.events.pipe(
    Stream.runForEach((event) =>
      event._tag === "ExternalRequestsChanged" ||
      ((event._tag === "TransactionWorkflowResourcesChanged" ||
        event._tag === "TransactionWorkflowEnded") &&
        event.workflowKind === "Yield")
        ? values.forgetTokenBalancesOf(event.owner)
        : Effect.void
    ),
    Effect.forkScoped
  );

  const revealHandles: ZamaServiceApi["revealHandles"] = Effect.fn(
    "ZamaService.revealHandles"
  )(
    function* (input) {
      const handles = yield* sdk.decryptHandles(input);
      yield* values.addHandles(handles);
    },
    logRevealFailure,
    whileAccount
  );

  const revealTokenBalance: ZamaServiceApi["revealTokenBalance"] = Effect.fn(
    "ZamaService.revealTokenBalance"
  )(
    function* (input) {
      const balance = yield* sdk.decryptTokenBalance(input);
      yield* values.addTokenBalance(
        new ConfidentialTokenBalanceKey({
          owner: input.owner,
          token: input.token,
        }),
        balance
      );
      return balance;
    },
    logRevealFailure,
    whileAccount
  );

  const preparation = yield* makeConfidentialPreparation({
    revealTokenBalance,
    sdk: {
      ...sdk,
      encrypt: (input) => whileAccount(sdk.encrypt(input)),
      publicDecrypt: (input) => whileAccount(sdk.publicDecrypt(input)),
    },
  });

  return {
    ...preparation,
    countMissingOperatorGrants: (input) =>
      countMissingOperatorGrants(sdk, input),
    planConversion: (input) => planConversion(sdk, input),
    revealHandles,
    revealTokenBalance,
  } satisfies ZamaServiceApi;
});

export class ZamaService extends Context.Service<ZamaService, ZamaServiceApi>()(
  "@stakekit/widget/services/zama/zama-service/ZamaService"
) {
  static readonly layer = Layer.effect(ZamaService, makeZamaService()).pipe(
    Layer.provide(FetchHttpClient.layer)
  );
}
