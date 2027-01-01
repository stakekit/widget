import type { Connector } from "@wagmi/core";
import { Effect, Option, Stream } from "effect";
import type { Chain } from "viem";

import type {
  TransactionHash,
  TransactionId,
} from "../../domain/identity/identifiers.ts";
import type { WalletRoutingId } from "../../domain/wallet/network.ts";
import type { WalletScopeOwner } from "../../domain/wallet/wallet-scope.ts";
import type { WalletSignFailure } from "./wallet-errors.ts";
import type { WalletBroadcastResult } from "./wallet-transactions.ts";

export type ConnectorWithFilteredChains = {
  $filteredChains: Stream.Stream<Chain[]>;
};

const isConnectorWithFilteredChains = (
  connector: Connector
): connector is Connector & ConnectorWithFilteredChains =>
  "$filteredChains" in connector && Stream.isStream(connector.$filteredChains);

/** The chains `connector` can use: its own choice, or the EVM ones. */
export const connectorChainsStream = (
  connector: Connector | undefined,
  evmChains: ReadonlyArray<Chain>
): Stream.Stream<ReadonlyArray<Chain>> =>
  connector !== undefined && isConnectorWithFilteredChains(connector)
    ? connector.$filteredChains
    : Stream.succeed(evmChains);

/** The chains `connector` can use now. */
export const connectorChains = (
  connector: Connector,
  evmChains: ReadonlyArray<Chain>
): Effect.Effect<ReadonlyArray<Chain>> =>
  Stream.runHead(connectorChainsStream(connector, evmChains)).pipe(
    Effect.map(Option.getOrElse(() => []))
  );

/** The External Provider's connector, which switches the host's wallet. */
export type ConnectorWithHostChain = {
  /**
   * The chain the host's wallet is on while the host reports `reported`. A
   * switch the widget asked for counts from its end until the host reports
   * another account, or another chain than before it, as a host may report it
   * late or never.
   */
  hostChainFor: (
    reported: WalletRoutingId | undefined
  ) => WalletRoutingId | undefined;
  /**
   * Whether the host is a Raw External Provider now: a network switch can
   * bring another account with it, also between EVM networks, and its
   * networks have no public chain ID.
   */
  isRawExternalProvider: () => boolean;
};

export const isConnectorWithHostChain = (
  connector: Connector
): connector is Connector & ConnectorWithHostChain =>
  "hostChainFor" in connector && typeof connector.hostChainFor === "function";

/** Whether `connector` is a Raw External Provider's. */
export const isRawExternalProvider = (connector: Connector | null): boolean =>
  connector !== null &&
  isConnectorWithHostChain(connector) &&
  connector.isRawExternalProvider();

/** A Yield transaction the Safe's owners executed from its proposal. */
export type ExecutedProposal = Readonly<{
  hash: TransactionHash;
  /** Run once Yield has the hash; until then the proposal is given again. */
  onRegistered: Effect.Effect<void>;
  transactionId: TransactionId;
}>;

/** The Safe's connector, which keeps what it proposed across page loads. */
export type ConnectorWithProposals = {
  /**
   * `owner`'s Yield transactions executed since the widget last looked: looks
   * at once, then at a slow pace.
   */
  readonly executedProposals: (
    owner: WalletScopeOwner
  ) => Stream.Stream<ExecutedProposal>;
  /**
   * Waits for the proposal kept for `owner`'s Yield transaction, never making
   * another; null without one.
   */
  readonly followProposal: (
    owner: WalletScopeOwner,
    transactionId: TransactionId
  ) => Effect.Effect<WalletBroadcastResult, WalletSignFailure> | null;
};

export const isConnectorWithProposals = (
  connector: Connector
): connector is Connector & ConnectorWithProposals =>
  "followProposal" in connector &&
  typeof connector.followProposal === "function";
