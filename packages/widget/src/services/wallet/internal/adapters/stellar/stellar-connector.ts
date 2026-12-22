import { createConnector } from "@wagmi/core";
import { Option, Schema, Stream } from "effect";
import type { Chain } from "viem";

import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type {
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import {
  StellarConnection,
  type StellarWalletClient,
} from "../../platform/stellar-wallets-kit-platform.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { toWagmiAccounts } from "../../wagmi-seam.ts";
import { stellar } from "../configured-chains.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import {
  followAccounts,
  makeWagmiConnectorEvents,
} from "../wagmi-connector-events.ts";
import { asWidgetConnector, type WidgetConnector } from "../wallet-signer.ts";
import { makeStellarSigner } from "./signer.ts";

type ExtraProps = ConnectorWithFilteredChains & WidgetConnector;

const reconnectStorageKey = "stellar.reconnect" as const;

const ReconnectRecord = Schema.Struct({
  ...StellarConnection.fields,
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
    const events = makeWagmiConnectorEvents(config.emitter);
    const accounts = followAccounts(events);

    const readReconnectRecord = async () => {
      const stored = await config.storage?.getItem(reconnectStorageKey);
      return Schema.decodeUnknownOption(ReconnectRecord)(stored);
    };

    const saveConnection = async (connection: StellarConnection) => {
      await config.storage?.setItem(reconnectStorageKey, {
        ...connection,
        connectorId: client.id,
      });
      currentAddress = connection.address;
    };

    const clearLocalConnection = async () => {
      currentAddress = null;
      try {
        await config.storage?.removeItem(reconnectStorageKey);
      } catch {
        // The in-memory connection remains authoritative when storage fails.
      }
    };
    const releaseListeners = client.subscribe((connection) => {
      if (connection === null) {
        void clearLocalConnection();
        accounts.reported([]);
        return;
      }
      currentAddress = connection.address;
      // An unsaved account is not restored after a reload.
      void saveConnection(connection).catch(() => undefined);
      accounts.reported([connection.address]);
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
        return await runWalletEffect(client.reconnect(stored.value));
      } catch (error) {
        await config.storage?.removeItem(reconnectStorageKey);
        throw error;
      }
    };

    return {
      ...walletDetailsParams,
      id: client.id,
      name: client.name,
      type: "stellar-wallet",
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
          await saveConnection(result);
        } catch (error) {
          await runWalletEffect(client.disconnect).catch(() => undefined);
          await clearLocalConnection();
          throw error;
        }

        accounts.connected([result.address]);
        return wagmiConnectResult(
          input?.withCapabilities,
          [result.address],
          stellar.id
        );
      },
      disconnect: async () => {
        accounts.disconnected();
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
      ...events,
      ...asWidgetConnector({
        signer: makeStellarSigner(client, () => currentAddress),
        releaseListeners,
      }),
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
