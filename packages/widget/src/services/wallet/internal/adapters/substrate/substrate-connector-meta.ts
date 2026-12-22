import type { SignerPayloadJSON } from "@polkadot/types/types";
import type { Effect } from "effect";

import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";

export const configMeta = { type: "substrateProvider" };

export const substrateSigningError = (cause: unknown) =>
  new WalletIntegrationError({
    cause,
    message: "Failed to sign transaction",
    operation: "substrate-sign",
  });

export type ExtraProps = ConnectorWithFilteredChains & WidgetConnector;

/**
 * Holds the wagmi chain a wallet is connected on, restored after reload. Each
 * wallet has its own key, so an abandoned connect that is approved late leaves
 * the connected wallet's alone.
 */
export const connectedChainStorageKey = (connectorId: string) =>
  `substrate.connectedChain.${connectorId}` as const;

export type StorageItem = {
  [key: `substrate.connectedChain.${string}`]: number;
};

type SubstrateSignerResult = Readonly<{
  signature: `0x${string}`;
  /** Absent or null: the extrinsic is encoded locally from `signature`. */
  signedTransaction?: string | Uint8Array | null;
}>;

/** What the shared Substrate wagmi connector consumes from a wallet. */
export type SubstrateWallet = Readonly<{
  /** Establishes the connection; must not prompt while reconnecting. */
  connect: (options: { readonly isReconnecting: boolean }) => Promise<void>;
  disconnect: () => Promise<void>;
  /** Connected addresses usable on the wagmi chain `chainId`. */
  getAccounts: (chainId: number) => ReadonlyArray<string>;
  /** Stops listening to the wallet and leaves it connected. */
  releaseListeners: () => void;
  /** Whether `connect({ isReconnecting: true })` can succeed silently. */
  canRestore: () => Promise<boolean>;
  signPayload: (
    payload: SignerPayloadJSON
  ) => Effect.Effect<SubstrateSignerResult, WalletIntegrationError>;
}>;
