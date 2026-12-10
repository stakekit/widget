import type { Connector } from "@wagmi/core";
import { Effect, Schema } from "effect";

import {
  WalletBroadcastError,
  type WalletCapabilityUnavailableError,
  WalletDecodeError,
} from "../../../wallet-errors.ts";
import {
  decodeWalletBroadcastResult,
  type WalletBroadcastResult,
} from "../../../wallet-transactions.ts";
import { requireTransactionSigner } from "../transaction-signing.ts";
import { isSolanaConnector } from "./solana-connector-meta.ts";
import { unsignedSolanaTransactionCodec } from "./transaction.ts";

export const makeSolanaWalletDriver = ({
  connector,
}: {
  readonly connector: Connector;
}) => ({
  signTransaction: ({
    tx,
  }: {
    readonly tx: string;
  }): Effect.Effect<
    WalletBroadcastResult,
    WalletBroadcastError | WalletCapabilityUnavailableError | WalletDecodeError
  > =>
    Effect.gen(function* () {
      const solana = yield* requireTransactionSigner(
        connector,
        isSolanaConnector(connector) ? connector : null
      );
      const decodedTx = yield* Schema.decodeEffect(
        unsignedSolanaTransactionCodec
      )(tx).pipe(Effect.mapError((cause) => new WalletDecodeError({ cause })));

      const signedTx = yield* Effect.tryPromise({
        try: () => solana.sendTransaction(decodedTx),
        catch: (cause) =>
          new WalletBroadcastError({ cause, customMessage: null }),
      });

      return yield* decodeWalletBroadcastResult(signedTx);
    }),
});
