import type { Connector } from "@wagmi/core";
import { Effect, Schema } from "effect";
import type { Address, Hex } from "viem";

import type { Action as BorrowAction } from "../../domain/borrow/action.ts";
import type { Transaction as BorrowTransaction } from "../../domain/borrow/transaction.ts";
import type {
  ActionTransaction,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import {
  type ExternalRequestId,
  SignedTransactionPayload,
  TransactionHash,
  WalletSignature,
} from "../../domain/identity/identifiers.ts";
import type { Network } from "../../domain/network/network.ts";
import type { Token } from "../../domain/token/token.ts";
import * as LegacyApi from "../../generated/api/legacy-schema.ts";
import {
  WalletOutcomeUnknownError,
  WalletSigningError,
} from "./wallet-errors.ts";

type YieldProviderDetail = {
  readonly name: string;
  readonly address: string | undefined;
  readonly rewardRate: number | undefined;
  readonly rewardType: string | undefined;
  readonly website: string | undefined;
  readonly logo: string | undefined;
};

/** Action context the wallet receives with every yield signing request. */
export type YieldActionMeta = {
  readonly actionId: YieldAction["id"];
  readonly actionType: YieldAction["type"];
  readonly address: YieldAction["address"];
  readonly amount: string | null;
  readonly amountRaw: string | null;
  readonly rawArguments: YieldAction["rawArguments"];
  readonly yieldId: YieldAction["yieldId"];
  readonly inputToken: Token | undefined;
  // Mutable because the host contract publishes a mutable array.
  readonly providersDetails: Array<YieldProviderDetail>;
};

/** Every field is always present (possibly `undefined`): hosts receive it as-is. */
export type YieldTransactionMeta = YieldActionMeta & {
  readonly annotatedTransaction: ActionTransaction["annotatedTransaction"];
  readonly gasEstimate: ActionTransaction["gasEstimate"];
  readonly structuredTransaction: ActionTransaction["structuredTransaction"];
  readonly txId: ActionTransaction["id"];
  readonly txType: ActionTransaction["type"];
};

type BorrowRawArguments = NonNullable<BorrowAction["rawArguments"]>;

export type BorrowTransactionMeta = {
  readonly actionId: BorrowAction["id"];
  readonly actionType: BorrowAction["action"];
  readonly address: BorrowAction["address"];
  readonly integrationId: BorrowAction["integrationId"];
  readonly rawArguments: {
    readonly amount?: string;
    readonly amountRaw?: string;
    readonly borrowAmount?: string;
    readonly collateralAmount?: string;
    readonly collateralAmountRaw?: string;
    readonly collateralTokenAddress?: NonNullable<
      BorrowRawArguments["collateralTokenAddress"]
    >;
    readonly marketId: BorrowRawArguments["marketId"];
    readonly repayAll?: boolean;
    readonly targetLtv?: string;
    readonly tokenAddress?: NonNullable<BorrowRawArguments["tokenAddress"]>;
  };
  readonly txId: BorrowTransaction["id"];
  readonly txType: BorrowTransaction["type"];
};

export const LegacyTransaction = LegacyApi.TransactionDto;
export type LegacyTransaction = typeof LegacyTransaction.Type;

type WalletEvmTransactionInputCommon = {
  readonly account?: Address;
  readonly chainId?: number;
  // `undefined` is passed to override a connector with Wagmi's current one.
  readonly connector?: Connector | undefined;
  readonly data?: Hex;
  readonly gas?: bigint;
  readonly to: Address;
  readonly value?: bigint;
};

export type WalletEvmTransactionInput = WalletEvmTransactionInputCommon &
  (
    | {
        readonly gasPrice?: bigint;
        readonly maxFeePerGas?: never;
        readonly maxPriorityFeePerGas?: never;
        readonly type: "legacy";
      }
    | {
        readonly gasPrice?: never;
        readonly maxFeePerGas: bigint;
        readonly maxPriorityFeePerGas?: bigint;
        readonly type: "eip1559";
      }
  );

type WalletSignTransactionInputFields = {
  /**
   * The Execution asking, the same on its every Retry. A wallet that
   * remembers what it proposed asks its user again only for another one.
   */
  readonly execution: symbol;
  readonly ledgerHwAppId: string | null;
  readonly network: Network;
  readonly tx: NonNullable<LegacyTransaction["unsignedTransaction"]>;
};

export type WalletSignTransactionInput = WalletSignTransactionInputFields &
  (
    | {
        readonly family: "yield";
        /**
         * Set only for a transaction Yield records: a host wallet that
         * implements `getTransactionStatus` may then answer with a
         * {@link WalletExternalRequestResult}. Never set for a Direct
         * Transaction, which no Yield transaction records.
         */
        readonly externalRequest?: boolean;
        readonly txMeta: YieldTransactionMeta;
      }
    | {
        readonly family: "borrow";
        readonly txMeta: BorrowTransactionMeta;
      }
  );

/**
 * A transaction the host wallet accepted as an External Transaction Request,
 * to broadcast later. Only answered to an `externalRequest` input.
 */
export type WalletExternalRequestResult = {
  readonly externalId: ExternalRequestId;
};

/** What a wallet answered for a transaction; tell them apart by `externalId` and `broadcasted`. */
export type WalletTransactionResult =
  | WalletBroadcastResult
  | WalletSignedPayloadResult
  | WalletExternalRequestResult;

export type WalletSignedPayloadResult = {
  readonly broadcasted: false;
  readonly signedTx: SignedTransactionPayload;
};

export type WalletBroadcastResult = {
  readonly broadcasted: true;
  readonly signedTx: TransactionHash;
};

/**
 * What a wallet answered for a transaction it signed and broadcast. Without
 * a hash it can't be followed, but it may have been sent all the same.
 */
export const decodeWalletBroadcastResult = (
  hash: unknown
): Effect.Effect<WalletBroadcastResult, WalletOutcomeUnknownError> =>
  Schema.decodeUnknownEffect(TransactionHash)(hash).pipe(
    Effect.mapBoth({
      onSuccess: (signedTx) => ({ broadcasted: true, signedTx }) as const,
      onFailure: (cause) => new WalletOutcomeUnknownError({ cause }),
    })
  );

/** What a wallet answered for a transaction it signed but did not broadcast. */
export const decodeWalletSignedPayloadResult = (
  payload: unknown
): Effect.Effect<WalletSignedPayloadResult, WalletSigningError> =>
  Schema.decodeUnknownEffect(SignedTransactionPayload)(payload).pipe(
    Effect.mapBoth({
      onSuccess: (signedTx) => ({ broadcasted: false, signedTx }) as const,
      onFailure: (cause) =>
        new WalletSigningError({ cause, operation: "transaction" }),
    })
  );

/** The signature a wallet answered for a message or typed data. */
export const decodeWalletSignature = (
  signature: unknown,
  operation: "message" | "typed-data"
): Effect.Effect<WalletSignature, WalletSigningError> =>
  Schema.decodeUnknownEffect(WalletSignature)(signature).pipe(
    Effect.mapError((cause) => new WalletSigningError({ cause, operation }))
  );
