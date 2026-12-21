import type { Connector } from "@wagmi/core";
import { Effect, Result, Schema } from "effect";

import type { WalletSignature } from "../../../../../domain/identity/identifiers.ts";
import type { Network } from "../../../../../domain/network/network.ts";
import type {
  BittensorTx,
  SKBorrowTx,
  SKTx,
  TronTx,
} from "../../../../../domain/wallet/contract.ts";
import { isEvmWalletNetwork } from "../../../../../domain/wallet/network.ts";
import type {
  ExternalProviderCancelled,
  ExternalProviderError,
} from "../../../external-provider.ts";
import type {
  WalletSignBorrowTypedDataInput,
  WalletSignPermitInput,
} from "../../../wallet-commands.ts";
import {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletDecodeError,
  WalletRequestCancelledError,
  WalletSigningError,
} from "../../../wallet-errors.ts";
import type {
  BorrowTransactionMeta,
  WalletBroadcastResult,
  WalletExternalRequestResult,
  YieldTransactionMeta,
} from "../../../wallet-transactions.ts";
import { decodeWalletPayload } from "../decode-wallet-payload.ts";
import {
  decodeAndPrepareBorrowEvmTransaction,
  decodeAndPrepareEvmTransaction,
  isEvmAddress,
} from "../evm/transaction.ts";
import {
  normalizeSolanaTransactionToHex,
  unsignedSolanaTransactionCodec,
} from "../solana/transaction.ts";
import { substratePayloadCodec } from "../substrate/transaction.ts";
import {
  normalizeTonTransactionToRaw,
  unsignedTonTransactionCodec,
} from "../ton/transaction.ts";
import { unsignedTronTransactionCodec } from "../tron/transaction.ts";
import { isExternalProviderConnector } from "./index.ts";

type HostFailure = ExternalProviderCancelled | ExternalProviderError;

const toSendError = (cause: HostFailure) =>
  cause._tag === "ExternalProviderCancelled"
    ? new WalletRequestCancelledError({ operation: "transaction" })
    : new WalletBroadcastError({
        cause,
        customMessage: cause.customMessage,
      });

const toSigningError =
  (operation: "message" | "typed-data") => (cause: HostFailure) =>
    cause._tag === "ExternalProviderCancelled"
      ? new WalletRequestCancelledError({ operation })
      : new WalletSigningError({ cause, operation });

const notEvmAccount = new WalletDecodeError({
  cause: "Connected account is not an EVM address",
});

const decodeExternalProviderTransaction = ({
  address,
  network,
  tx,
}: {
  readonly address: string;
  readonly network: Network;
  readonly tx: string;
}): Effect.Effect<SKTx, WalletDecodeError> => {
  if (isEvmWalletNetwork(network)) {
    if (!isEvmAddress(address)) return Effect.fail(notEvmAccount);
    return decodeAndPrepareEvmTransaction({ address, tx }).pipe(
      Effect.mapBoth({
        onSuccess: (decodedTx): SKTx => ({ type: "evm", tx: decodedTx }),
        onFailure: (cause) => new WalletDecodeError({ cause }),
      })
    );
  }

  if (network === "ton") {
    return Effect.fromResult(
      decodeWalletPayload(
        Schema.fromJsonString(unsignedTonTransactionCodec),
        tx
      )
    ).pipe(
      Effect.flatMap((decodedTx) =>
        normalizeTonTransactionToRaw(decodedTx).pipe(
          Effect.mapError(() => "Failed to normalize TON tx")
        )
      ),
      Effect.mapBoth({
        onSuccess: (decodedTx): SKTx => ({ type: "ton", tx: decodedTx }),
        onFailure: (cause) => new WalletDecodeError({ cause }),
      })
    );
  }

  const result: Result.Result<SKTx, string> = (() => {
    if (network === "solana") {
      return decodeWalletPayload(unsignedSolanaTransactionCodec, tx).pipe(
        Result.map((decodedTx) => ({
          type: "solana",
          tx: normalizeSolanaTransactionToHex(decodedTx),
        }))
      );
    }

    if (network === "tron") {
      return decodeWalletPayload(
        Schema.fromJsonString(unsignedTronTransactionCodec),
        tx
      ).pipe(
        Result.map((decodedTx): TronTx => ({ type: "tron", tx: decodedTx }))
      );
    }

    if (network === "bittensor") {
      return decodeWalletPayload(
        Schema.fromJsonString(substratePayloadCodec),
        tx
      ).pipe(
        Result.map((decodedTx): BittensorTx => ({
          type: "bittensor",
          tx: decodedTx,
        }))
      );
    }

    return Result.fail("Unsupported network");
  })();

  return Result.isFailure(result)
    ? Effect.fail(new WalletDecodeError({ cause: result.failure }))
    : Effect.succeed(result.success);
};

const decodeBorrowExternalProviderTransaction = ({
  address,
  network,
  tx,
}: {
  readonly address: string;
  readonly network: Network;
  readonly tx: string;
}): Effect.Effect<SKBorrowTx, WalletDecodeError> => {
  if (!isEvmWalletNetwork(network)) {
    return Effect.fail(
      new WalletDecodeError({ cause: "Unsupported Borrow network" })
    );
  }
  if (!isEvmAddress(address)) return Effect.fail(notEvmAccount);

  return decodeAndPrepareBorrowEvmTransaction({ address, tx }).pipe(
    Effect.mapBoth({
      onSuccess: (decodedTx): SKBorrowTx => ({ type: "evm", tx: decodedTx }),
      onFailure: (cause) => new WalletDecodeError({ cause }),
    })
  );
};

type ExternalProviderTransactionInput = {
  readonly address: string;
  readonly network: Network;
  readonly tx: string;
} & (
  | {
      readonly family: "yield";
      readonly externalRequest?: boolean;
      readonly txMeta: YieldTransactionMeta;
    }
  | {
      readonly family: "borrow";
      readonly txMeta: BorrowTransactionMeta;
    }
);

export const makeExternalProviderWalletDriver = ({
  connector,
}: {
  readonly connector: Connector;
}) => ({
  signMessage: ({
    message,
  }: {
    readonly message: string;
  }): Effect.Effect<
    WalletSignature,
    | WalletCapabilityUnavailableError
    | WalletRequestCancelledError
    | WalletSigningError
  > =>
    Effect.gen(function* () {
      if (!isExternalProviderConnector(connector)) {
        return yield* new WalletCapabilityUnavailableError({
          capability: "message",
          connectorId: connector.id,
        });
      }

      return yield* connector
        .signMessage(message)
        .pipe(Effect.mapError(toSigningError("message")));
    }),
  signTypedData: (
    input: WalletSignBorrowTypedDataInput
  ): Effect.Effect<
    WalletSignature,
    | WalletCapabilityUnavailableError
    | WalletRequestCancelledError
    | WalletSigningError
  > =>
    Effect.gen(function* () {
      if (!isExternalProviderConnector(connector)) {
        return yield* new WalletCapabilityUnavailableError({
          capability: "typed-data",
          connectorId: connector.id,
        });
      }

      return yield* connector
        .signTypedData(input.typedData, input.txMeta)
        .pipe(Effect.mapError(toSigningError("typed-data")));
    }),
  signZamaPermit: (
    input: WalletSignPermitInput
  ): Effect.Effect<
    WalletSignature,
    | WalletCapabilityUnavailableError
    | WalletRequestCancelledError
    | WalletSigningError
  > =>
    Effect.gen(function* () {
      if (
        !isExternalProviderConnector(connector) ||
        !connector.canSignZamaPermit()
      ) {
        return yield* new WalletCapabilityUnavailableError({
          capability: "typed-data",
          connectorId: connector.id,
        });
      }

      return yield* connector
        .signZamaPermit(input.typedData, input.meta)
        .pipe(Effect.mapError(toSigningError("typed-data")));
    }),
  signTransaction: (
    input: ExternalProviderTransactionInput
  ): Effect.Effect<
    WalletBroadcastResult | WalletExternalRequestResult,
    | WalletBroadcastError
    | WalletCapabilityUnavailableError
    | WalletDecodeError
    | WalletRequestCancelledError
  > =>
    Effect.gen(function* () {
      if (!isExternalProviderConnector(connector)) {
        return yield* new WalletCapabilityUnavailableError({
          capability: "transaction",
          connectorId: connector.id,
        });
      }

      if (input.family === "borrow") {
        const decodedTx = yield* decodeBorrowExternalProviderTransaction({
          address: input.address,
          network: input.network,
          tx: input.tx,
        });
        const signedTx = yield* connector
          .sendBorrowTransaction(decodedTx, input.txMeta)
          .pipe(Effect.mapError(toSendError));
        return { broadcasted: true, signedTx } satisfies WalletBroadcastResult;
      }

      const decodedTx = yield* decodeExternalProviderTransaction({
        address: input.address,
        network: input.network,
        tx: input.tx,
      });
      const sent = yield* connector
        .sendTransaction(decodedTx, input.txMeta, {
          externalRequest: input.externalRequest === true,
        })
        .pipe(Effect.mapError(toSendError));
      return typeof sent === "string"
        ? ({
            broadcasted: true,
            signedTx: sent,
          } satisfies WalletBroadcastResult)
        : ({
            externalId: sent.externalId,
          } satisfies WalletExternalRequestResult);
    }),
});
