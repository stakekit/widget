import { Effect, Result, Schema } from "effect";

import type { Network } from "../../../../../domain/network/network.ts";
import type {
  BittensorTx,
  SKBorrowTx,
  SKTx,
  TronTx,
} from "../../../../../domain/wallet/contract.ts";
import { isHostWalletNetwork } from "../../../../../domain/wallet/host-wallet-network.ts";
import {
  getWalletRoutingId,
  isEvmWalletNetwork,
  type WalletRoutingId,
} from "../../../../../domain/wallet/network.ts";
import type { WalletScopeOwner } from "../../../../../domain/wallet/wallet-scope.ts";
import type { ExternalProviderSnapshot } from "../../../../config/external-provider-snapshot.ts";
import type {
  ExternalProvider,
  ExternalProviderError,
  ExternalProviderFailure,
} from "../../../external-provider.ts";
import {
  WalletBroadcastError,
  WalletDecodeError,
  type WalletOutcomeUnknownError,
  WalletOwnerMismatchError,
  WalletRequestCancelledError,
  WalletRequestUnsupportedError,
  WalletSigningError,
} from "../../../wallet-errors.ts";
import { decodeWalletPayload } from "../decode-wallet-payload.ts";
import {
  decodeAndPrepareBorrowEvmTransaction,
  decodeAndPrepareEvmTransaction,
  requireEvmAccount,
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
import { requireOwnerAccount } from "../transaction-signing.ts";
import { unsignedTronTransactionCodec } from "../tron/transaction.ts";
import type { WalletSigner } from "../wallet-signer.ts";

/** The host's failure as the wallet's; `failed` words one it can retry. */
const toWalletError =
  <Failed>(
    operation: WalletRequestCancelledError["operation"],
    failed: (cause: ExternalProviderError) => Failed
  ) =>
  (failure: ExternalProviderFailure) => {
    switch (failure._tag) {
      case "ExternalProviderCancelled":
        return new WalletRequestCancelledError({ operation });
      case "ExternalProviderUnsupported":
        return new WalletRequestUnsupportedError({
          customMessage: failure.customMessage,
        });
      case "ExternalProviderError":
        return failed(failure);
    }
  };

const toBroadcastError = toWalletError(
  "transaction",
  (cause) =>
    new WalletBroadcastError({ cause, customMessage: cause.customMessage })
);

const toSendError = (
  failure: ExternalProviderFailure | WalletOutcomeUnknownError
) =>
  failure._tag === "WalletOutcomeUnknownError"
    ? failure
    : toBroadcastError(failure);

const toSigningError = (operation: "message" | "typed-data") =>
  toWalletError(
    operation,
    (cause) => new WalletSigningError({ cause, operation })
  );

const decodeExternalProviderTransaction = ({
  address,
  network,
  tx,
}: {
  readonly address: string;
  readonly network: Network;
  readonly tx: string;
}): Effect.Effect<SKTx, WalletDecodeError> => {
  if (!isHostWalletNetwork(network)) {
    return Effect.fail(new WalletDecodeError({ cause: "Unsupported network" }));
  }

  if (isEvmWalletNetwork(network)) {
    return requireEvmAccount(address).pipe(
      Effect.flatMap((account) =>
        decodeAndPrepareEvmTransaction({ address: account, tx }).pipe(
          Effect.mapError((cause) => new WalletDecodeError({ cause }))
        )
      ),
      Effect.map((decodedTx): SKTx => ({ type: "evm", tx: decodedTx }))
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
    switch (network) {
      case "solana":
        return decodeWalletPayload(unsignedSolanaTransactionCodec, tx).pipe(
          Result.map((decodedTx) => ({
            type: "solana",
            tx: normalizeSolanaTransactionToHex(decodedTx),
          }))
        );
      case "tron":
        return decodeWalletPayload(
          Schema.fromJsonString(unsignedTronTransactionCodec),
          tx
        ).pipe(
          Result.map((decodedTx): TronTx => ({ type: "tron", tx: decodedTx }))
        );
      case "bittensor":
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

  return requireEvmAccount(address).pipe(
    Effect.flatMap((account) =>
      decodeAndPrepareBorrowEvmTransaction({ address: account, tx }).pipe(
        Effect.mapError((cause) => new WalletDecodeError({ cause }))
      )
    ),
    Effect.map((decodedTx): SKBorrowTx => ({ type: "evm", tx: decodedTx }))
  );
};

type HostWalletNow = Pick<
  ExternalProviderSnapshot,
  "currentAddress" | "supportedChainIds"
> &
  Readonly<{ currentChain?: WalletRoutingId | undefined }>;

/** Whether the host's wallet is on `network`, and still supports it. */
const isOnNetwork = (
  { currentChain, supportedChainIds }: HostWalletNow,
  network: WalletScopeOwner["network"]
) => {
  const chainId = getWalletRoutingId(network);
  return (
    (currentChain === undefined || currentChain === chainId) &&
    (supportedChainIds === undefined ||
      supportedChainIds.some((supported) => supported === chainId))
  );
};

/** The host signs; it words its own cancellation as a `cancelled` result. */
export const makeExternalProviderSigner = (
  provider: Pick<
    ExternalProvider,
    | "canSignZamaPermit"
    | "sendBorrowTransaction"
    | "sendTransaction"
    | "sendUnsignedPayload"
    | "signMessage"
    | "signTypedData"
    | "signZamaPermit"
    | "takesUnsignedPayloads"
  >,
  /** The host's wallet now; Wallet State follows it a moment later. */
  current: () => HostWalletNow
): WalletSigner => {
  const requireOwner = (
    operation: Parameters<typeof requireOwnerAccount>[0],
    owner: WalletScopeOwner
  ) =>
    Effect.suspend(() => {
      const wallet = current();
      return requireOwnerAccount(operation, owner, wallet.currentAddress).pipe(
        Effect.andThen(
          isOnNetwork(wallet, owner.network)
            ? Effect.void
            : Effect.fail(
                new WalletOwnerMismatchError({
                  operation,
                  reason: "network-changed",
                })
              )
        )
      );
    });
  const signPermit: NonNullable<WalletSigner["signPermit"]> = ({
    meta,
    owner,
    typedData,
  }) =>
    requireOwner("typed-data", owner).pipe(
      Effect.andThen(
        provider
          .signZamaPermit(typedData, meta)
          .pipe(Effect.mapError(toSigningError("typed-data")))
      )
    );

  return {
    signMessage: ({ message, owner }) =>
      requireOwner("message", owner).pipe(
        Effect.andThen(
          provider
            .signMessage(message)
            .pipe(Effect.mapError(toSigningError("message")))
        )
      ),
    signTypedData: ({ owner, txMeta, typedData }) =>
      requireOwner("typed-data", owner).pipe(
        Effect.andThen(
          provider
            .signTypedData(typedData, txMeta)
            .pipe(Effect.mapError(toSigningError("typed-data")))
        )
      ),
    // The host can add or drop its permit support while the Widget runs.
    get signPermit() {
      return provider.canSignZamaPermit() ? signPermit : undefined;
    },
    signTransaction: Effect.fn("signExternalProviderTransaction")(function* ({
      owner,
      ...input
    }) {
      const target = {
        address: owner.address,
        network: input.network,
        tx: input.tx,
      };
      if (input.family === "borrow") {
        const decodedTx =
          yield* decodeBorrowExternalProviderTransaction(target);
        yield* requireOwner("transaction", owner);
        const signedTx = yield* provider
          .sendBorrowTransaction(decodedTx, input.txMeta)
          .pipe(Effect.mapError(toSendError));
        return { broadcasted: true, signedTx } as const;
      }

      // Before any decoder: the host signs exactly what the API built.
      if (provider.takesUnsignedPayloads()) {
        yield* requireOwner("transaction", owner);
        const signedTx = yield* provider
          .sendUnsignedPayload(
            { network: input.network, unsignedTransaction: input.tx },
            input.txMeta
          )
          .pipe(Effect.mapError(toSendError));
        return { broadcasted: true, signedTx } as const;
      }

      const decodedTx = yield* decodeExternalProviderTransaction(target);
      yield* requireOwner("transaction", owner);
      const sent = yield* provider
        .sendTransaction(decodedTx, input.txMeta, {
          externalRequest: input.externalRequest === true,
        })
        .pipe(Effect.mapError(toSendError));
      return typeof sent === "string"
        ? ({ broadcasted: true, signedTx: sent } as const)
        : { externalId: sent.externalId };
    }),
  };
};
