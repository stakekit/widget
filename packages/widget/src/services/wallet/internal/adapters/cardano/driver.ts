import type { Connector } from "@wagmi/core";
import { Effect } from "effect";

import type {
  WalletCapabilityUnavailableError,
  WalletSigningError,
} from "../../../wallet-errors.ts";
import type { WalletSignedPayloadResult } from "../../../wallet-transactions.ts";
import {
  requireTransactionSigner,
  signedPayloadResult,
} from "../transaction-signing.ts";
import { isCardanoConnector } from "./cardano-connector-meta.ts";

export const makeCardanoWalletDriver = ({
  connector,
}: {
  readonly connector: Connector;
}) => ({
  signTransaction: ({
    tx,
  }: {
    readonly tx: string;
  }): Effect.Effect<
    WalletSignedPayloadResult,
    WalletCapabilityUnavailableError | WalletSigningError
  > =>
    requireTransactionSigner(
      connector,
      isCardanoConnector(connector) ? connector : null
    ).pipe(
      Effect.flatMap((cardano) =>
        signedPayloadResult(cardano.signTransaction(tx))
      )
    ),
});
