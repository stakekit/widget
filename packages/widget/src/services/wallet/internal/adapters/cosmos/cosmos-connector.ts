import type { CreateConnectorFn } from "@wagmi/core";
import { createConnector } from "@wagmi/core";
import { SignDoc, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import {
  Array as EArray,
  Effect,
  Option,
  Result,
  Schema,
  Stream,
} from "effect";
import { Base64, Hex } from "effect/encoding";
import type { Chain } from "viem";

import {
  WalletAddress,
  type WalletAddress as WalletAddressType,
} from "../../../../../domain/identity/identifiers.ts";
import type {
  WalletAvailability,
  WalletDescriptor,
} from "../../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import { WalletConnectTopic } from "../../platform/wallet-connect-protocol.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import {
  fromWagmiChainId,
  toWagmiAccounts,
  toWagmiChainId,
} from "../../wagmi-seam.ts";
import { makeCurrentValueStream } from "../current-value-stream.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { makeWagmiConnectorEvents } from "../wagmi-connector-events.ts";
import type { CosmosChain, CosmosChainsMap } from "./chains.ts";
import type { CosmosChainWallet, ExtraProps } from "./cosmos-connector-meta.ts";
import { configMeta } from "./cosmos-connector-meta.ts";

export type CosmosWalletConnection = Readonly<{
  address: string;
  wallet: CosmosChainWallet;
}>;

export const cosmosWalletConnectStorageKey = "cosmos.walletConnect" as const;

export const CosmosWalletConnectRecord = Schema.Struct({
  connectorId: Schema.String,
  topic: WalletConnectTopic,
  chainId: Schema.String,
  address: Schema.String,
});

/** The chain an extension wallet last connected on, restored after reload. */
export const cosmosExtensionChainStorageKey = "cosmos.extensionChain" as const;

export const CosmosExtensionChainRecord = Schema.Struct({
  connectorId: Schema.String,
  chainId: Schema.String,
});

export type CosmosStorage = {
  [cosmosWalletConnectStorageKey]: typeof CosmosWalletConnectRecord.Type;
  [cosmosExtensionChainStorageKey]: typeof CosmosExtensionChainRecord.Type;
};

export type CosmosConnectorStorage = Parameters<
  CreateConnectorFn<unknown, ExtraProps, CosmosStorage>
>[0]["storage"];

/** One wallet's connection lifecycle, bound to a single wagmi connector. */
export type CosmosWalletSession = Readonly<{
  connect: (chain: CosmosChain) => Promise<CosmosWalletConnection>;
  /**
   * Restores the persisted connection, on the chain it was made on, without
   * suggesting a chain or proposing a session (an extension may still ask the
   * user to unlock it); rejects when nothing restorable exists.
   */
  restore: () => Promise<CosmosWalletConnection>;
  isAuthorized: () => Promise<boolean>;
  disconnect: (chain: CosmosChain) => Promise<void>;
}>;

export type CosmosWallet = Readonly<{
  id: string;
  name: string;
  iconUrl: string;
  availability: WalletAvailability;
  makeSession: (
    input: Readonly<{
      connectorId: string;
      /** The chains the widget offers; a session restores only these. */
      chains: ReadonlyArray<CosmosChain>;
      storage: CosmosConnectorStorage;
      /** The wallet ended the connection. */
      onEnded: () => void;
      /** The wallet switched the connected chain's account. */
      onAccountChanged: (next: CosmosWalletConnection) => void;
    }>
  ) => CosmosWalletSession;
}>;

export const createCosmosConnector = ({
  wallet,
  cosmosChainsMap,
  cosmosWagmiChains,
  persistPublicKey,
  runWalletEffect,
}: {
  wallet: CosmosWallet;
  cosmosChainsMap: Partial<CosmosChainsMap>;
  cosmosWagmiChains: Chain[];
  runWalletEffect: RunWalletEffect;
  persistPublicKey: (input: {
    readonly address: WalletAddressType;
    readonly publicKey: string;
  }) => Promise<void>;
}): WalletDescriptor => ({
  id: wallet.id,
  name: wallet.name,
  iconUrl: wallet.iconUrl,
  iconBackground: "transparent",
  availability: wallet.availability,
  chainGroup: {
    iconUrl: getWalletNetworkLogo("cosmos"),
    title: "Cosmos",
    id: "cosmos",
  },
  createConnector: (walletDetailsParams) =>
    createConnector<unknown, ExtraProps, CosmosStorage>((config) => {
      const chains = Object.values(cosmosChainsMap).map(({ chain }) => chain);
      const initialChain =
        cosmosChainsMap.cosmos?.chain ??
        EArray.head(chains).pipe(Option.getOrUndefined);

      if (!initialChain) throw new Error("Cosmos chain not found");

      let currentChain = initialChain;
      let connection: CosmosWalletConnection | null = null;
      const chainWallet = makeCurrentValueStream<CosmosChainWallet | null>(
        null
      );

      const setConnection = (next: CosmosWalletConnection | null) => {
        connection = next;
        chainWallet.set(next?.wallet ?? null);
      };

      const { onAccountsChanged, onChainChanged, onDisconnect } =
        makeWagmiConnectorEvents(config.emitter);

      const session = wallet.makeSession({
        connectorId: wallet.id,
        chains,
        storage: config.storage,
        onEnded: () => {
          setConnection(null);
          config.emitter.emit("disconnect");
        },
        onAccountChanged: (next) => {
          setConnection(next);
          onAccountsChanged([next.address]);
        },
      });

      const persistAccountPublicKey = async (signer: CosmosChainWallet) => {
        const { address, pubkey } = await runWalletEffect(signer.getAccount);

        await persistPublicKey({
          address: Schema.decodeSync(WalletAddress)(address),
          publicKey: Base64.encode(pubkey),
        });
      };

      /**
       * Holds the connection a connect produced, unless the wallet reported a
       * newer account on the same chain while it ran. Returns the one held.
       */
      const adopt = (
        before: CosmosWalletConnection | null,
        next: CosmosWalletConnection
      ) => {
        if (
          connection === before ||
          connection?.wallet.chainId !== next.wallet.chainId
        ) {
          setConnection(next);
        }
        return connection ?? next;
      };

      const connect: ReturnType<CreateConnectorFn>["connect"] = async (
        args
      ) => {
        config.emitter.emit("message", { type: "connecting" });

        const requestedChainId =
          args?.chainId === undefined
            ? undefined
            : fromWagmiChainId(args.chainId);
        const before = connection;
        const next = args?.isReconnecting
          ? await session.restore()
          : await session.connect(
              // The host's initial chain, when it is one of this connector's chains.
              chains.find((chain) => chain.chainId === requestedChainId) ??
                currentChain
            );
        currentChain =
          chains.find((chain) => chain.chainId === next.wallet.chainId) ??
          currentChain;
        const held = adopt(before, next);

        if (!args?.isReconnecting) await persistAccountPublicKey(held.wallet);
        // The user may have switched accounts while the key was saved.
        const latest = connection ?? held;

        return wagmiConnectResult(
          args?.withCapabilities,
          [latest.address],
          toWagmiChainId(latest.wallet.chainId)
        );
      };

      const switchChain: ReturnType<CreateConnectorFn>["switchChain"] = async ({
        chainId,
      }) => {
        const wagmiChain = config.chains.find((c) => c.id === chainId);
        const routingId = fromWagmiChainId(chainId);
        const chain = chains.find((chain) => chain.chainId === routingId);

        if (!wagmiChain || !chain) throw new Error("Chain not found");

        const before = connection;
        const next = await session.connect(chain);
        currentChain = chain;
        const held = adopt(before, next);
        await persistAccountPublicKey(held.wallet);
        // The user may have switched accounts while the key was saved.
        const latest = connection ?? held;

        onChainChanged(chainId.toString());
        onAccountsChanged([latest.address]);

        return wagmiChain;
      };

      const signTransaction = ({
        cw,
        tx,
      }: {
        cw: CosmosChainWallet;
        tx: string;
      }) =>
        Effect.try({
          try: () => SignDoc.decode(Result.getOrThrow(Hex.decode(tx))),
          catch: (cause) =>
            new WalletIntegrationError({
              cause,
              message: "Invalid Cosmos sign document",
              operation: "cosmos-sign-direct",
            }),
        }).pipe(
          Effect.flatMap(cw.signDirect),
          Effect.flatMap((response) =>
            Effect.try({
              // The wallet may modify the document; encode what it signed.
              try: () =>
                Hex.encode(
                  TxRaw.encode({
                    authInfoBytes: response.signed.authInfoBytes,
                    bodyBytes: response.signed.bodyBytes,
                    signatures: [
                      Result.getOrThrow(
                        Base64.decode(response.signature.signature)
                      ),
                    ],
                  }).finish()
                ),
              catch: (cause) =>
                new WalletIntegrationError({
                  cause,
                  message: "Invalid Cosmos signature",
                  operation: "cosmos-sign-direct",
                }),
            })
          )
        );

      return {
        ...walletDetailsParams,
        id: wallet.id,
        name: wallet.id,
        type: configMeta.type,
        $filteredChains: Stream.succeed(cosmosWagmiChains),
        $chainWallet: chainWallet.changes,
        connect,
        switchChain,
        onAccountsChanged,
        onChainChanged,
        onDisconnect,
        getAccounts: async () =>
          toWagmiAccounts(connection ? [connection.address] : []),
        isAuthorized: async () => {
          try {
            return await session.isAuthorized();
          } catch {
            return false;
          }
        },
        getChainId: async () => toWagmiChainId(currentChain.chainId),
        getProvider: async () => ({}),
        disconnect: async () => {
          setConnection(null);
          await session.disconnect(currentChain);
        },
        signTransaction,
      };
    }),
});
