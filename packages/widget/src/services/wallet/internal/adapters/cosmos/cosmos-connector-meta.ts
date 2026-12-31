import type { Connector } from "@wagmi/core";
import type { SignDoc } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import type { Effect, Stream } from "effect";

import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";

export const configMeta = { type: "cosmosProvider" };

type CosmosAccount = Readonly<{
  address: string;
  pubkey: Uint8Array;
}>;

type CosmosDirectSignResponse = Readonly<{
  /** The document the wallet signed; it may differ from the requested one. */
  signed: Pick<SignDoc, "bodyBytes" | "authInfoBytes">;
  /** The base64 signature over `signed`. */
  signature: Readonly<{ signature: string }>;
}>;

/** The connected account's signer on one Cosmos chain. */
export type CosmosChainWallet = Readonly<{
  /** Cosmos chain id, e.g. `cosmoshub-4`. */
  chainId: string;
  getAccount: Effect.Effect<CosmosAccount, WalletIntegrationError>;
  signDirect: (
    signDoc: SignDoc
  ) => Effect.Effect<CosmosDirectSignResponse, WalletIntegrationError>;
}>;

export type CosmosWalletConnection = Readonly<{
  address: string;
  wallet: CosmosChainWallet;
}>;

export type ExtraProps = ConnectorWithFilteredChains &
  WidgetConnector & {
    /** The connected chain wallet; `null` while disconnected. */
    $chainWallet: Stream.Stream<CosmosChainWallet | null>;
  };

export type CosmosConnector = Connector & ExtraProps;

export const isCosmosConnector = (
  connector: Connector
): connector is CosmosConnector => connector.type === configMeta.type;
