import { Effect, Schema, SchemaTransformation, Struct } from "effect";

import * as BorrowApi from "../../generated/api/borrow.ts";
import { OpenLiterals, TolerantNullOr } from "../decoding/response-schema.ts";
import { ExactBaseUnitAmount } from "../finance/scalars.ts";
import {
  SignedTransactionPayload,
  TransactionHash,
  WalletSignature,
} from "../identity/identifiers.ts";
import { TransactionId, WalletAddress } from "./ids.ts";
import { BorrowNetwork } from "./network.ts";

export const Transaction = Schema.Struct({
  ...Struct.pick(BorrowApi.TransactionDto.fields, [
    "status",
    "signingFormat",
    "signablePayload",
  ]),
  address: WalletAddress,
  // oxlint-disable-next-line widget/no-financial-finite-from-string -- chain IDs stay safe integer numbers
  chainId: Schema.FiniteFromString,
  id: TransactionId,
  network: BorrowNetwork,
  type: OpenLiterals(BorrowApi.TransactionDto.fields.type),
});
export type Transaction = typeof Transaction.Type;

const HexString = Schema.TemplateLiteral([Schema.Literal("0x"), Schema.String]);
const Countish = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.BigInt,
]).pipe(
  Schema.decodeTo(
    Schema.Natural,
    SchemaTransformation.transform<number, string | number | bigint>({
      decode: Number,
      encode: (value) => value,
    })
  )
);

// The API quotes legacy (0) or EIP-1559 (2) transactions only.
const BorrowEvmTransactionType = Countish.check(
  Schema.makeFilter((value) =>
    value === 0 || value === 2 ? true : "expected EVM transaction type 0 or 2"
  )
);

const BorrowWalletEvmSignablePayload = Schema.Struct({
  chainId: Schema.optionalKey(Countish),
  data: HexString,
  from: HexString,
  gasLimit: ExactBaseUnitAmount,
  gasPrice: Schema.optionalKey(ExactBaseUnitAmount),
  maxFeePerGas: Schema.optionalKey(ExactBaseUnitAmount),
  maxPriorityFeePerGas: Schema.optionalKey(ExactBaseUnitAmount),
  to: HexString,
  type: Schema.optionalKey(BorrowEvmTransactionType),
  value: Schema.optionalKey(ExactBaseUnitAmount),
});

const BorrowEvmSignablePayloadInput = Schema.Union([
  BorrowWalletEvmSignablePayload,
  Schema.fromJsonString(BorrowWalletEvmSignablePayload),
]);

const BorrowWalletEvmTransactionInput = Schema.Struct({
  signablePayload: BorrowEvmSignablePayloadInput,
  signingFormat: Schema.optionalKey(Schema.Literal("EVM_TRANSACTION")),
});

const BorrowEip712TypeProperty = Schema.Struct({
  name: Schema.String,
  type: Schema.String,
});

const BorrowEip712TypedDataPayload = Schema.Struct({
  domain: Schema.Struct({
    chainId: Schema.optionalKey(Countish),
    name: Schema.optionalKey(Schema.String),
    salt: Schema.optionalKey(HexString),
    verifyingContract: Schema.optionalKey(HexString),
    version: Schema.optionalKey(Schema.String),
  }),
  message: Schema.Record(Schema.String, Schema.Json),
  primaryType: Schema.String,
  types: Schema.Record(Schema.String, Schema.Array(BorrowEip712TypeProperty)),
});

const BorrowEip712TypedDataInput = Schema.Union([
  BorrowEip712TypedDataPayload,
  Schema.fromJsonString(BorrowEip712TypedDataPayload),
]);

const optionalBaseUnitAmount = <K extends string>(
  key: K,
  value: bigint | undefined
) => (value === undefined ? {} : { [key]: value.toString() });

const encodeWalletPayloadJson = Schema.encodeEffect(
  Schema.fromJsonString(Schema.Unknown)
);

/** The payload the wallet signs, as JSON, and the chain it names. */
export const decodeBorrowTransactionForWallet = (transaction: Transaction) =>
  Schema.decodeUnknownEffect(BorrowWalletEvmTransactionInput)(transaction).pipe(
    Effect.flatMap(({ signablePayload: payload }) => {
      const chainId = payload.chainId ?? transaction.chainId;
      return encodeWalletPayloadJson({
        chainId,
        data: payload.data,
        from: payload.from,
        gasLimit: payload.gasLimit.toString(),
        ...optionalBaseUnitAmount("gasPrice", payload.gasPrice),
        ...optionalBaseUnitAmount("maxFeePerGas", payload.maxFeePerGas),
        ...optionalBaseUnitAmount(
          "maxPriorityFeePerGas",
          payload.maxPriorityFeePerGas
        ),
        to: payload.to,
        type: payload.type ?? 0,
        value: (payload.value ?? 0n).toString(),
      }).pipe(Effect.map((tx) => ({ chainId, tx })));
    })
  );

export const decodeBorrowTypedDataForWallet = (transaction: Transaction) =>
  Schema.decodeUnknownEffect(BorrowEip712TypedDataInput)(
    transaction.signablePayload
  ).pipe(
    Effect.map((typedData) => {
      const { chainId, ...domain } = typedData.domain;
      return {
        domain: {
          ...domain,
          ...(chainId === undefined ? {} : { chainId }),
        },
        message: typedData.message,
        primaryType: typedData.primaryType,
        types: Object.fromEntries(
          Object.entries(typedData.types).filter(
            ([typeName]) => typeName !== "EIP712Domain"
          )
        ),
      };
    })
  );

/** A typed-data step is submitted as its signature, a transaction as its payload. */
export const SubmitTransactionCommand = Schema.Struct({
  signedPayload: Schema.optionalKey(
    Schema.Union([SignedTransactionPayload, WalletSignature])
  ),
  transactionHash: Schema.optionalKey(TransactionHash),
});
export type SubmitTransactionCommand = typeof SubmitTransactionCommand.Type;

export const SubmitTransactionResult = Schema.Struct({
  ...Struct.pick(BorrowApi.SubmitTransactionResponseDto.fields, [
    "link",
    "status",
  ]),
  transactionHash: Schema.optionalKey(
    TolerantNullOr(TransactionHash, {
      operation: "borrow-transaction-submit",
      field: "transactionHash",
    })
  ),
});
export type SubmitTransactionResult = typeof SubmitTransactionResult.Type;
