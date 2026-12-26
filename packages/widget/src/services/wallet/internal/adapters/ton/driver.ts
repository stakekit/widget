import type { Connector } from "@wagmi/core";
import { Effect } from "effect";

import type {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
} from "../../../wallet-errors.ts";
import type { WalletBroadcastResult } from "../../../wallet-transactions.ts";
import {
  broadcastResult,
  requireTransactionSigner,
} from "../transaction-signing.ts";
import { isTonConnector } from "./ton-connector-meta.ts";

export const makeTonWalletDriver = ({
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
    WalletBroadcastError | WalletCapabilityUnavailableError
  > =>
    requireTransactionSigner(
      connector,
      isTonConnector(connector) ? connector : null
    ).pipe(Effect.flatMap((ton) => broadcastResult(ton.signTransaction(tx)))),
});
