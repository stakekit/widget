import type { Connector } from "@wagmi/core";
import { Effect } from "effect";

import {
  requireTransactionSigner,
  signedPayloadResult,
} from "../transaction-signing.ts";
import {
  type CosmosChainWallet,
  isCosmosConnector,
} from "./cosmos-connector-meta.ts";

export const makeCosmosWalletDriver = ({
  chainWallet,
  connector,
}: {
  readonly chainWallet: CosmosChainWallet | null;
  readonly connector: Connector;
}) => ({
  signTransaction: ({ tx }: { readonly tx: string }) =>
    requireTransactionSigner(
      connector,
      isCosmosConnector(connector) && chainWallet
        ? { cosmos: connector, cw: chainWallet }
        : null
    ).pipe(
      Effect.flatMap(({ cosmos, cw }) =>
        signedPayloadResult(cosmos.signTransaction({ cw, tx }))
      )
    ),
});
