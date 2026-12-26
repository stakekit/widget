import { createConnector } from "@wagmi/core";
import { Effect, Option, Schema, Stream } from "effect";
import type { Chain } from "viem";

import type {
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { StellarWalletClient } from "../../platform/stellar-wallets-kit-platform.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { toWagmiAccounts } from "../../wagmi-seam.ts";
import { stellar } from "../configured-chains.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import {
  type ExtraProps,
  stellarConnectorType,
} from "./stellar-connector-meta.ts";

const reconnectStorageKey = "stellar.reconnect" as const;

const ReconnectRecord = Schema.Struct({
  address: Schema.String,
  connectorId: Schema.String,
});

export type StellarStorage = {
  [reconnectStorageKey]: typeof ReconnectRecord.Type;
};

const createStellarConnector = ({
  client,
  runWalletEffect,
  walletDetailsParams,
}: {
  readonly client: StellarWalletClient;
  readonly runWalletEffect: RunWalletEffect;
  readonly walletDetailsParams: WalletDetailsParams;
}) =>
  createConnector<StellarWalletClient, ExtraProps, StellarStorage>((config) => {
    let currentAddress: string | null = null;

    const readReconnectRecord = async () => {
      const stored = await config.storage?.getItem(reconnectStorageKey);
      return Schema.decodeUnknownOption(ReconnectRecord)(stored);
    };

    const clearLocalConnection = async () => {
      currentAddress = null;
      try {
        await config.storage?.removeItem(reconnectStorageKey);
      } catch {
        // The in-memory connection remains authoritative when storage fails.
      }
    };
    client.subscribeEnded(() => {
      void clearLocalConnection();
      config.emitter.emit("disconnect");
    });

    const restoreConnection = async () => {
      try {
        const stored = await readReconnectRecord();
        if (Option.isNone(stored) || stored.value.connectorId !== client.id) {
          throw new WalletIntegrationError({
            message: "No valid Stellar wallet connection was saved",
            operation: "stellar-reconnect",
          });
        }
        return await runWalletEffect(client.reconnect(stored.value.address));
      } catch (error) {
        await config.storage?.removeItem(reconnectStorageKey);
        throw error;
      }
    };

    return {
      ...walletDetailsParams,
      id: client.id,
      name: client.name,
      type: stellarConnectorType,
      connect: async (input) => {
        config.emitter.emit("message", { type: "connecting" });
        const result = input?.isReconnecting
          ? await restoreConnection()
          : await runWalletEffect(client.connect);
        if (!result.address) {
          throw new WalletIntegrationError({
            message: "Select an account in the Stellar wallet",
            operation: "stellar-read-address",
          });
        }
        try {
          await config.storage?.setItem(reconnectStorageKey, {
            address: result.address,
            connectorId: client.id,
          });
          currentAddress = result.address;
        } catch (error) {
          await runWalletEffect(client.disconnect).catch(() => undefined);
          await clearLocalConnection();
          throw error;
        }

        return wagmiConnectResult(
          input?.withCapabilities,
          [currentAddress],
          stellar.id
        );
      },
      disconnect: async () => {
        await runWalletEffect(client.disconnect).catch(() => undefined);
        await clearLocalConnection();
      },
      getAccounts: async () =>
        toWagmiAccounts(currentAddress ? [currentAddress] : []),
      getChainId: async () => stellar.id,
      getProvider: async () => client,
      isAuthorized: async () => {
        const stored = await readReconnectRecord();
        return Option.isSome(stored) && stored.value.connectorId === client.id;
      },
      onAccountsChanged: (accounts) => {
        if (accounts.length === 0) {
          config.emitter.emit("disconnect");
          return;
        }
        config.emitter.emit("change", { accounts: toWagmiAccounts(accounts) });
      },
      onChainChanged: (chainId) => {
        config.emitter.emit("change", { chainId: Number(chainId) });
      },
      onDisconnect: () => {
        config.emitter.emit("disconnect");
      },
      signTransaction: (input) =>
        client.signTransaction(input).pipe(
          Effect.tapError(() =>
            Effect.promise(async () => {
              await clearLocalConnection();
              config.emitter.emit("disconnect");
            })
          )
        ),
      switchChain: async () => {
        throw new WalletIntegrationError({
          message: "Stellar wallets support mainnet only",
          operation: "stellar-switch-chain",
        });
      },
      $filteredChains: Stream.succeed<Chain[]>([stellar]),
    };
  });

export const getStellarConnectors = ({
  clients,
  runWalletEffect,
}: {
  readonly clients: ReadonlyArray<StellarWalletClient>;
  readonly runWalletEffect: RunWalletEffect;
}): WalletList[number] => ({
  groupName: "Stellar",
  wallets: clients.map((client) => () => ({
    id: client.id,
    name: client.name,
    iconUrl: client.iconUrl,
    iconBackground: "#fff",
    availability: client.availability,
    chainGroup: {
      id: "stellar",
      title: "Stellar",
      iconUrl: getWalletNetworkLogo("stellar"),
    },
    createConnector: (walletDetailsParams) =>
      createStellarConnector({
        client,
        runWalletEffect,
        walletDetailsParams,
      }),
  })),
});
