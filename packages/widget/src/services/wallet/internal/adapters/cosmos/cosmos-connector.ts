import { decodeSignature } from "@cosmjs/amino";
import { fromHex, toBase64, toHex } from "@cosmjs/encoding";
import { SignDoc, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { Array as EArray, Effect, Option, Schema, Stream } from "effect";
import type { Chain } from "viem";
import type { CreateConnectorFn } from "wagmi";
import { createConnector } from "wagmi";

import { WalletAddress } from "../../../../../domain/identity/identifiers";
import { AdditionalAddresses } from "../../../../../domain/wallet/address";
import type {
  WalletAvailability,
  WalletDescriptor,
} from "../../../wallet-descriptors";
import { WalletIntegrationError } from "../../../wallet-errors";
import { WalletConnectTopic } from "../../platform/wallet-connect-protocol";
import { getWalletNetworkLogo } from "../../runtime/assets";
import type { RunWalletEffect } from "../../runtime/effect-runner";
import {
  fromWagmiChainId,
  toWagmiAccounts,
  toWagmiChainId,
} from "../../wagmi-seam";
import { makeCurrentValueStream } from "../current-value-stream";
import { wagmiConnectResult } from "../wagmi-connect-result";
import { makeWagmiConnectorEvents } from "../wagmi-connector-events";
import type { CosmosChainsAssets, CosmosChainsMap } from "./chains";
import type { CosmosChainWallet, ExtraProps } from "./cosmos-connector-meta";
import { configMeta } from "./cosmos-connector-meta";
import type { PublicKeyStore } from "./public-key-store";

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
  /** Resolves once the wallet can be asked to connect. */
  ready: () => Promise<void>;
  connect: (chain: CosmosChainsAssets) => Promise<CosmosWalletConnection>;
  /**
   * Restores the persisted connection, on the chain it was made on, without
   * prompting; rejects when nothing restorable exists.
   */
  restore: () => Promise<CosmosWalletConnection>;
  isAuthorized: () => Promise<boolean>;
  disconnect: (chain: CosmosChainsAssets) => Promise<void>;
}>;

export type CosmosWallet = Readonly<{
  id: string;
  name: string;
  iconUrl: string;
  availability: WalletAvailability;
  makeSession: (
    input: Readonly<{
      connectorId: string;
      storage: CosmosConnectorStorage;
      /** The wallet ended the connection. */
      onEnded: () => void;
    }>
  ) => CosmosWalletSession;
}>;

export const createCosmosConnector = ({
  wallet,
  cosmosChainsMap,
  cosmosWagmiChains,
  publicKeys,
  runWalletEffect,
}: {
  wallet: CosmosWallet;
  cosmosChainsMap: Partial<CosmosChainsMap>;
  cosmosWagmiChains: Chain[];
  runWalletEffect: RunWalletEffect;
  publicKeys: PublicKeyStore;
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

      const session = wallet.makeSession({
        connectorId: wallet.id,
        storage: config.storage,
        onEnded: () => {
          setConnection(null);
          config.emitter.emit("disconnect");
        },
      });

      const persistAccountPublicKey = async (signer: CosmosChainWallet) => {
        const { address, pubkey } = await runWalletEffect(signer.getAccount);

        await runWalletEffect(
          publicKeys.persist({
            address: Schema.decodeSync(WalletAddress)(address),
            publicKey: toBase64(pubkey),
          })
        );
      };

      const connect: ReturnType<CreateConnectorFn>["connect"] = async (
        args
      ) => {
        config.emitter.emit("message", { type: "connecting" });

        const requestedChainId =
          args?.chainId === undefined
            ? undefined
            : fromWagmiChainId(args.chainId);
        const next = args?.isReconnecting
          ? await session.restore()
          : await session.connect(
              // The host's initial chain, when it is one of this connector's chains.
              chains.find((chain) => chain.chain_id === requestedChainId) ??
                currentChain
            );
        currentChain =
          chains.find((chain) => chain.chain_id === next.wallet.chainId) ??
          currentChain;
        setConnection(next);

        if (!args?.isReconnecting) await persistAccountPublicKey(next.wallet);

        return wagmiConnectResult(
          args?.withCapabilities,
          [next.address],
          toWagmiChainId(next.wallet.chainId)
        );
      };

      const switchChain: ReturnType<CreateConnectorFn>["switchChain"] = async ({
        chainId,
      }) => {
        const wagmiChain = config.chains.find((c) => c.id === chainId);
        const routingId = fromWagmiChainId(chainId);
        const chain = chains.find((chain) => chain.chain_id === routingId);

        if (!wagmiChain || !chain) throw new Error("Chain not found");

        const next = await session.connect(chain);
        currentChain = chain;
        setConnection(next);
        await persistAccountPublicKey(next.wallet);

        onChainChanged(chainId.toString());
        onAccountsChanged([next.address]);

        return wagmiChain;
      };

      const { onAccountsChanged, onChainChanged, onDisconnect } =
        makeWagmiConnectorEvents(config.emitter);

      const signTransaction = ({
        cw,
        tx,
      }: {
        cw: CosmosChainWallet;
        tx: string;
      }) =>
        Effect.try({
          try: () => SignDoc.decode(fromHex(tx)),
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
                toHex(
                  TxRaw.encode({
                    authInfoBytes: response.signed.authInfoBytes,
                    bodyBytes: response.signed.bodyBytes,
                    signatures: [decodeSignature(response.signature).signature],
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
        setup: () => session.ready(),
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
        getChainId: async () => toWagmiChainId(currentChain.chain_id),
        getProvider: async () => ({}),
        disconnect: async () => {
          setConnection(null);
          await session.disconnect(currentChain);
        },
        signTransaction,
        // The stored key first: reading it from the signer may prompt.
        additionalAddresses: (address) =>
          Effect.gen(function* () {
            const signer = chainWallet.get();
            if (!signer) return null;
            const storedPublicKey = yield* publicKeys.read(address);
            const cosmosPubKey = storedPublicKey
              ? storedPublicKey
              : toBase64((yield* signer.getAccount).pubkey);
            return yield* Schema.decodeEffect(AdditionalAddresses)({
              cosmosPubKey,
            });
          }).pipe(
            Effect.mapError(
              (cause) =>
                new WalletIntegrationError({
                  cause,
                  message: "could not read the Cosmos public key",
                  operation: "cosmos-additional-addresses",
                })
            )
          ),
      };
    }),
});
