import type BigNumber from "bignumber.js";
import { Option, Result, Schema } from "effect";

import {
  type ActionTransaction,
  TransactionGasEstimateJson,
  type YieldAction,
} from "../earn/action-models.ts";
import type { EarnYieldWithProvider } from "../earn/yield-schema.ts";
import type {
  TokenAddress,
  ValidatorAddress,
} from "../identity/identifiers.ts";
import { NATIVE_TOKEN_ADDRESS, type Token } from "../token/token.ts";

export type TransactionType = ActionTransaction["type"];
export type ActionType = YieldAction["type"];
export type ActionStatus = YieldAction["status"];
export type TransactionStatus = ActionTransaction["status"];

type Override<T1, T2> = Omit<T1, keyof T2> & T2;

export type ExitReceiveToken = Readonly<{
  readonly address: TokenAddress;
  readonly symbol: string;
}>;

type TransactionGasEstimate = {
  amount: BigNumber;
  gasLimit?: string;
  token: Token;
} | null;

export const ActionStatus = {
  CANCELED: "CANCELED",
  CREATED: "CREATED",
  WAITING_FOR_NEXT: "WAITING_FOR_NEXT",
  PROCESSING: "PROCESSING",
  FAILED: "FAILED",
  SUCCESS: "SUCCESS",
  STALE: "STALE",
} as const satisfies Record<ActionStatus, ActionStatus>;

export const TransactionStatus = {
  NOT_FOUND: "NOT_FOUND",
  CREATED: "CREATED",
  BLOCKED: "BLOCKED",
  WAITING_FOR_SIGNATURE: "WAITING_FOR_SIGNATURE",
  SIGNED: "SIGNED",
  BROADCASTED: "BROADCASTED",
  PENDING: "PENDING",
  CONFIRMED: "CONFIRMED",
  FAILED: "FAILED",
  SKIPPED: "SKIPPED",
} as const satisfies Record<TransactionStatus, TransactionStatus>;

const toLower = (value: string) => value.toLowerCase();

/**
 * The yield token an action argument names, by address, symbol or the native
 * sentinel, across every token the yield accepts or pays out.
 */
export const findYieldToken = (
  yieldDto: EarnYieldWithProvider,
  value: string
): Token | undefined => {
  const needle = toLower(value);

  return [
    yieldDto.token,
    ...yieldDto.tokens,
    ...yieldDto.inputTokens,
    ...(yieldDto.outputToken ? [yieldDto.outputToken] : []),
  ].find((token) => {
    const address = token.address ? toLower(token.address) : null;

    return (
      address === needle ||
      token.symbol.toLowerCase() === needle ||
      (needle === NATIVE_TOKEN_ADDRESS && !token.address)
    );
  });
};

export const getActionInputToken = ({
  actionDto,
  inputToken,
  yieldDto,
}: {
  actionDto: YieldAction;
  inputToken?: Token;
  yieldDto?: EarnYieldWithProvider | null;
}): Token | undefined => {
  if (inputToken) {
    return inputToken;
  }

  if (!yieldDto) {
    return undefined;
  }

  const inputTokenValue = actionDto.rawArguments?.inputToken;

  return (
    (inputTokenValue ? findYieldToken(yieldDto, inputTokenValue) : undefined) ??
    yieldDto.token ??
    yieldDto.tokens?.[0]
  );
};

export const getActionValidatorAddresses = (
  actionDto: YieldAction
): ReadonlyArray<ValidatorAddress> | null =>
  actionDto.rawArguments?.validatorAddresses ??
  (actionDto.rawArguments?.validatorAddress
    ? [actionDto.rawArguments.validatorAddress]
    : null);

export const getTransactionGasEstimate = (
  transactionDto: ActionTransaction
): TransactionGasEstimate =>
  transactionDto.gasEstimate
    ? Schema.decodeOption(TransactionGasEstimateJson)(
        transactionDto.gasEstimate
      ).pipe(Option.getOrNull)
    : null;

/**
 * Returns stake transactions that can be signed or checked. A failed or
 * blocked transaction makes the complete Action invalid.
 */
export const getValidStakeSessionTx = (action: YieldAction) => {
  const validAction: YieldAction = {
    ...action,
    transactions: action.transactions.filter(
      (
        transaction
      ): transaction is Override<
        ActionTransaction,
        {
          status: Override<
            ActionTransaction["status"],
            Exclude<ActionTransaction["status"], "SKIPPED">
          >;
        }
      > => transaction.status !== "SKIPPED"
    ),
  };

  return validAction.transactions.some((transaction) =>
    isTransactionError(transaction.status)
  )
    ? Result.fail(new Error("Transaction failed"))
    : Result.succeed(validAction);
};

export const isTransactionError = (status: TransactionStatus) =>
  status === "FAILED" || status === "BLOCKED";
