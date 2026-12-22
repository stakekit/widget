import {
  Context,
  Data,
  Duration,
  Effect,
  Layer,
  Schedule,
  Schema,
} from "effect";
import {
  BaseError,
  type Chain,
  type Client,
  erc20Abi,
  type Hex,
  isAddress,
  numberToHex,
  type ReplacementReason,
  RpcError,
  RpcRequestError,
  TransactionNotFoundError,
  type Transport,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import {
  estimateFeesPerGas,
  estimateGas,
  getTransaction,
  getTransactionCount,
  readContract,
  sendRawTransaction,
  waitForTransactionReceipt,
} from "viem/actions";

import type { Erc20Approval } from "../../domain/action/direct-transaction.ts";
import type { EvmChainIds } from "../../domain/wallet/chain-ids.ts";
import { WalletService } from "../wallet/wallet-service.ts";

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

export class EvmRpcError extends Data.TaggedError("EvmRpcError")<{
  readonly cause: unknown;
  readonly operation: string;
}> {}

/** The node refused a broadcast and does not hold the transaction. */
export class EvmBroadcastRejectedError extends Data.TaggedError(
  "EvmBroadcastRejectedError"
)<{
  readonly cause: unknown;
}> {}

/**
 * How a broadcast transaction ended. A confirmed one gives the hash it was
 * mined with, another than it was sent with if the user sped it up. A dropped
 * one was never mined: the network lost it, or the user cancelled it or sent
 * another transaction in its place.
 */
type EvmTransactionOutcome =
  | { readonly _tag: "Confirmed"; readonly hash: Hex }
  | { readonly _tag: "Dropped" }
  | { readonly _tag: "Reverted" };

/**
 * The account and nonce of a sent transaction, which one that replaces it
 * shares. They follow it once the node forgot its hash.
 */
export type EvmSender = Readonly<{
  readonly from: Hex;
  readonly nonce: number;
}>;

/** A page on `chain`'s default block explorer; `null` when it names none. */
const explorerPageUrl = (
  chain: Pick<Chain, "blockExplorers"> | undefined,
  page: string
): string | null => {
  const explorer = chain?.blockExplorers?.default.url;
  return explorer ? `${explorer.replace(/\/$/, "")}/${page}` : null;
};

/**
 * An account's page on `chain`'s default block explorer; `null` when the
 * chain names none, as only EVM chains do.
 */
export const explorerAddressUrl = (
  chain: Pick<Chain, "blockExplorers">,
  address: string
): string | null => explorerPageUrl(chain, `address/${address}`);

type EvmRpcApi = Readonly<{
  /** The unsigned EIP-1559 transaction a wallet signs, gas and fees estimated. */
  readonly prepare: (input: {
    readonly chainId: EvmChainIds;
    readonly data: Hex;
    readonly from: Hex;
    readonly to: Hex;
  }) => Effect.Effect<string, EvmRpcError>;
  /**
   * What sending `transactions` in order from `from` would cost, in the
   * chain's native base units at its current max fee per gas. One that cannot
   * be simulated before the earlier ones land costs its `fallbackGas`
   * instead; without one, its failure fails the estimate.
   */
  readonly estimateFee: (input: {
    readonly chainId: EvmChainIds;
    readonly from: string;
    readonly transactions: ReadonlyArray<{
      readonly data: Hex;
      readonly fallbackGas: bigint | null;
      readonly to: Hex;
    }>;
  }) => Effect.Effect<bigint, EvmRpcError>;
  /**
   * Broadcasts `signedTx`; one the node already knows counts as broadcast.
   * Only an error the node answered while not holding it is a rejection.
   */
  readonly broadcast: (input: {
    readonly chainId: EvmChainIds;
    readonly hash: Hex;
    readonly signedTx: Hex;
  }) => Effect.Effect<void, EvmBroadcastRejectedError | EvmRpcError>;
  /**
   * Follows a sent transaction, or the one that took its place, to its end.
   * Fails when that end is unknown, as it is for a hash the node forgot
   * unless `sender` still has its nonce to spend.
   */
  readonly awaitOutcome: (input: {
    readonly chainId: EvmChainIds;
    readonly data: Hex;
    readonly hash: Hex;
    readonly sender: EvmSender | null;
    readonly to: Hex;
  }) => Effect.Effect<EvmTransactionOutcome, EvmRpcError>;
  /** Who sent `hash`; null when the node does not tell within seconds. */
  readonly findSender: (input: {
    readonly chainId: EvmChainIds;
    readonly hash: Hex;
  }) => Effect.Effect<EvmSender | null>;
  readonly explorerUrl: (input: {
    readonly chainId: EvmChainIds;
    readonly hash: Hex;
  }) => string | null;
  /** How much of `token` `owner` currently lets `spender` move. */
  readonly readAllowance: (
    input: Omit<Erc20Approval, "amount"> & { readonly chainId: EvmChainIds }
  ) => Effect.Effect<bigint, EvmRpcError>;
}>;

/** Long enough for a congested chain. */
const receiptTimeout = Duration.minutes(5);
/** The wallet's answer waits for this read, so a slow node is not waited on. */
const senderTimeout = Duration.seconds(5);

const tryRpc = <A>(
  operation: string,
  run: (signal: AbortSignal) => Promise<A>
) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new EvmRpcError({ cause, operation }),
  });

/** Whether no transaction, mined or pending, uses `sender`'s nonce. */
const isNonceUnspent = (
  client: Client<Transport, Chain>,
  { from, nonce }: EvmSender
) =>
  tryRpc("get-transaction-count", () =>
    getTransactionCount(client, { address: from, blockTag: "pending" })
  ).pipe(Effect.map((next) => next <= nonce));

/** EVM reads and broadcasts for transactions the widget builds itself. */
export class EvmRpc extends Context.Service<EvmRpc, EvmRpcApi>()(
  "@stakekit/widget/services/evm-rpc/evm-rpc/EvmRpc"
) {
  static readonly layer = Layer.effect(
    EvmRpc,
    Effect.gen(function* () {
      const wallet = yield* WalletService;
      const clientFor = (chainId: EvmChainIds) =>
        wallet.getEvmClient(chainId).pipe(
          Effect.mapError(
            (error) =>
              new EvmRpcError({
                cause: error.cause ?? error,
                operation: "client",
              })
          )
        );

      return {
        readAllowance: ({ chainId, owner, spender, token }) =>
          clientFor(chainId).pipe(
            Effect.flatMap((client) =>
              tryRpc("read-allowance", () =>
                readContract(client, {
                  abi: erc20Abi,
                  address: token,
                  args: [owner, spender],
                  functionName: "allowance",
                })
              )
            )
          ),
        awaitOutcome: ({ chainId, data, hash, sender, to }) =>
          Effect.gen(function* () {
            const client = yield* clientFor(chainId);
            // A replaced transaction resolves with its replacement's receipt;
            // only a repriced one still does what was sent.
            let replaced: ReplacementReason | null = null;
            return yield* tryRpc("wait-receipt", (signal) =>
              waitForTransactionReceipt(client, {
                hash,
                signal,
                onReplaced: ({ reason }) => {
                  replaced = reason;
                },
                ...(sender && {
                  replacement: { ...sender, input: data, to, value: 0n },
                }),
                timeout: Duration.toMillis(receiptTimeout),
              })
            ).pipe(
              Effect.map((receipt): EvmTransactionOutcome => {
                if (replaced !== null && replaced !== "repriced") {
                  return { _tag: "Dropped" };
                }
                return receipt.status === "success"
                  ? { _tag: "Confirmed", hash: receipt.transactionHash }
                  : { _tag: "Reverted" };
              }),
              // A node forgets a hash that was replaced as well as one it
              // dropped. Only an unspent nonce, with nothing pending on it
              // either, tells that nothing was sent.
              Effect.catchIf(
                (error) =>
                  error.cause instanceof WaitForTransactionReceiptTimeoutError,
                (error) =>
                  tryRpc("get-transaction", () =>
                    getTransaction(client, { hash })
                  ).pipe(
                    Effect.as(false),
                    Effect.catch((probe) =>
                      sender && probe.cause instanceof TransactionNotFoundError
                        ? isNonceUnspent(client, sender)
                        : Effect.fail(error)
                    ),
                    Effect.mapError(() => error),
                    Effect.filterOrFail(
                      (dropped) => dropped,
                      () => error
                    ),
                    Effect.as({ _tag: "Dropped" } as const)
                  )
              )
            );
          }),
        findSender: ({ chainId, hash }) =>
          clientFor(chainId).pipe(
            Effect.flatMap((client) =>
              tryRpc("get-transaction", () => getTransaction(client, { hash }))
            ),
            Effect.map(({ from, nonce }): EvmSender => ({ from, nonce })),
            // A node may learn of a transaction after the wallet sent it.
            Effect.retry({ schedule: Schedule.spaced("1 second"), times: 3 }),
            Effect.timeout(senderTimeout),
            Effect.orElseSucceed(() => null)
          ),
        broadcast: ({ chainId, hash, signedTx }) =>
          Effect.gen(function* () {
            const client = yield* clientFor(chainId);
            yield* tryRpc("broadcast", () =>
              sendRawTransaction(client, { serializedTransaction: signedTx })
            ).pipe(
              // A retried broadcast the node already accepted is not a failure.
              Effect.catch((error) =>
                tryRpc("get-transaction", () =>
                  getTransaction(client, { hash })
                ).pipe(
                  // Only a node that answered refused it; a transport failure
                  // or timeout may still have delivered it.
                  Effect.mapError((probe) =>
                    probe.cause instanceof TransactionNotFoundError &&
                    error.cause instanceof BaseError &&
                    error.cause.walk(
                      (cause) =>
                        cause instanceof RpcError ||
                        cause instanceof RpcRequestError
                    ) !== null
                      ? new EvmBroadcastRejectedError({ cause: error.cause })
                      : error
                  )
                )
              )
            );
          }),
        explorerUrl: ({ chainId, hash }) =>
          explorerPageUrl(wallet.getEvmChain(chainId), `tx/${hash}`),
        prepare: ({ chainId, data, from, to }) =>
          Effect.gen(function* () {
            const client = yield* clientFor(chainId);
            const [gas, fees] = yield* tryRpc("prepare-transaction", () =>
              Promise.all([
                estimateGas(client, { account: from, data, to }),
                estimateFeesPerGas(client),
              ])
            );
            return yield* encodeJson({
              chainId,
              data,
              from,
              gasLimit: numberToHex((gas * 12n) / 10n),
              maxFeePerGas: numberToHex(fees.maxFeePerGas),
              maxPriorityFeePerGas: numberToHex(fees.maxPriorityFeePerGas),
              to,
              type: 2,
            }).pipe(
              Effect.mapError(
                (cause) =>
                  new EvmRpcError({ cause, operation: "prepare-transaction" })
              )
            );
          }),
        estimateFee: ({ chainId, from, transactions }) =>
          Effect.gen(function* () {
            if (!isAddress(from, { strict: false })) {
              return yield* new EvmRpcError({
                cause: `Not an EVM sender address: ${from}`,
                operation: "estimate-fee",
              });
            }
            const client = yield* clientFor(chainId);
            const [fees, gas] = yield* Effect.all(
              [
                tryRpc("estimate-fee", () => estimateFeesPerGas(client)),
                Effect.forEach(
                  transactions,
                  ({ data, fallbackGas, to }) =>
                    tryRpc("estimate-fee", () =>
                      estimateGas(client, { account: from, data, to })
                    ).pipe(
                      Effect.catch((error) =>
                        fallbackGas === null
                          ? Effect.fail(error)
                          : Effect.succeed(fallbackGas)
                      )
                    ),
                  { concurrency: "unbounded" }
                ),
              ],
              { concurrency: "unbounded" }
            );
            return (
              gas.reduce((total, used) => total + used, 0n) * fees.maxFeePerGas
            );
          }),
      } satisfies EvmRpcApi;
    })
  );
}
