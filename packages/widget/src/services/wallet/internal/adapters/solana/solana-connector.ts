import {
  WalletNotReadyError,
  WalletReadyState,
} from "@solana/wallet-adapter-base";
import {
  type Connection,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import { createConnector } from "@wagmi/core";
import { Effect, Stream } from "effect";

import portoIcon from "../../../../../shared/assets/porto.svg";
import type { HostProfile } from "../../../../config/host-profile.ts";
import type {
  Chain,
  WalletAvailability,
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import { WalletNotAvailableError } from "../../../wallet-errors.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { SolanaWalletDescriptor } from "../../runtime/solana-runtime.ts";
import { WalletConnectSolanaAdapter } from "../../runtime/solana-wallet-connect-adapter.ts";
import { toWagmiAccount } from "../../wagmi-seam.ts";
import { solana } from "../configured-chains.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { makeWagmiConnectorEvents } from "../wagmi-connector-events.ts";
import {
  type ExtraProps,
  extensionInstallUrls,
  type StorageItem,
} from "./solana-connector-meta.ts";
import { decodeSolanaTransactionToBuffer } from "./transaction.ts";

export const deserializeSolanaTransaction = (
  tx: string
): Transaction | VersionedTransaction => {
  const decodedTx = decodeSolanaTransactionToBuffer(tx);
  let versionedError: unknown;

  try {
    return VersionedTransaction.deserialize(decodedTx.buffer);
  } catch (error) {
    versionedError = error;
  }

  try {
    return Transaction.from(decodedTx.buffer);
  } catch (legacyError) {
    throw new Error(
      `Failed to deserialize Solana transaction. encoding=${decodedTx.encoding} bufferLength=${decodedTx.buffer.length} VersionedTransaction error: ${
        versionedError instanceof Error
          ? versionedError.message
          : String(versionedError)
      }. Legacy Transaction error: ${
        legacyError instanceof Error ? legacyError.message : String(legacyError)
      }`
    );
  }
};

const createSolanaConnector = ({
  solanaWallet,
  walletDetailsParams,
  connection,
}: {
  solanaWallet: SolanaWalletDescriptor;
  walletDetailsParams: WalletDetailsParams;
  connection: Connection;
}) =>
  createConnector<unknown, ExtraProps, StorageItem>((config) => {
    // A wallet-side WalletConnect session end has no wagmi caller; report it.
    if (solanaWallet.adapter instanceof WalletConnectSolanaAdapter) {
      solanaWallet.adapter.subscribeEnded(() =>
        config.emitter.emit("disconnect")
      );
    }
    return {
      ...walletDetailsParams,
      isSolanaConnector: true,
      solanaAdapter: solanaWallet.adapter,
      solanaAdapterSource: solanaWallet.source,
      id: solanaWallet.adapter.name,
      name: solanaWallet.adapter.name,
      type: solanaWallet.adapter.name,
      showQrModal: false,
      sendTransaction: async (tx) => {
        const solanaTx = deserializeSolanaTransaction(tx);

        const signed = await solanaWallet.adapter.sendTransaction(
          solanaTx,
          connection
        );
        return signed;
      },
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        await config.storage?.removeItem("solana.disconnected");

        const walletId = solanaWallet.adapter.name;
        // Adapters keep a settled readyState; ask whether the provider is still there.
        if (
          solanaWallet.readyState !== WalletReadyState.Loadable &&
          !solanaWallet.isPresent()
        ) {
          throw new WalletNotAvailableError({ walletId });
        }
        await solanaWallet.adapter.connect().catch((error: unknown) => {
          if (error instanceof WalletNotReadyError) {
            throw new WalletNotAvailableError({ walletId });
          }
          throw error;
        });

        const address = solanaWallet.adapter.publicKey?.toBase58();
        if (!address) throw new Error("No account found");

        return wagmiConnectResult(args?.withCapabilities, [address], solana.id);
      },
      disconnect: async () => {
        await config.storage?.setItem("solana.disconnected", true);
        await solanaWallet.adapter.disconnect();
      },
      getAccounts: async () => {
        const address = solanaWallet.adapter.publicKey?.toBase58();
        if (!address) throw new Error("No account found");
        return [toWagmiAccount(address)];
      },
      switchChain: async () => solana,
      getChainId: async () => solana.id,
      isAuthorized: async () => {
        const isDisconnected = await config.storage?.getItem(
          "solana.disconnected"
        );

        if (isDisconnected) return false;

        const recentConnectorId =
          await config.storage?.getItem("recentConnectorId");

        if (
          recentConnectorId &&
          recentConnectorId === solanaWallet.adapter.name
        ) {
          await solanaWallet.adapter.autoConnect();
        }

        return !!(
          solanaWallet.adapter.connected &&
          solanaWallet.adapter.publicKey?.toBase58()
        );
      },

      ...makeWagmiConnectorEvents(config.emitter),
      getProvider: async () => ({}),
      $filteredChains: Stream.succeed<Chain[]>([solana]),
    };
  });

/**
 * Loadable adapters (WalletConnect, Solana Mobile) connect without an
 * extension; the rest need their provider in the page, checked live.
 */
const availability = ({
  adapter,
  isPresent,
  readyState,
}: SolanaWalletDescriptor): WalletAvailability => {
  if (readyState === WalletReadyState.Loadable) return { _tag: "Remote" };
  if (readyState === WalletReadyState.Unsupported) {
    return { _tag: "Injected", detect: Effect.succeed(false) };
  }
  const installUrl = extensionInstallUrls[adapter.name];
  return {
    _tag: "Injected",
    detect: Effect.sync(
      () => adapter.readyState === WalletReadyState.Installed && isPresent()
    ),
    ...(installUrl === undefined ? {} : { installUrl }),
  };
};

export const getSolanaConnectors = ({
  wallets,
  connection,
  walletCatalogue,
}: {
  wallets: ReadonlyArray<SolanaWalletDescriptor>;
  connection: Connection;
  walletCatalogue: HostProfile["walletCatalogue"];
}): WalletList[number] => {
  const porto = walletCatalogue === "porto";

  return {
    groupName: "Solana",
    wallets: wallets
      .filter((w) =>
        porto ? w.adapter instanceof WalletConnectSolanaAdapter : true
      )
      .map((w) => () => ({
        id: w.adapter.name,
        name: porto ? "Porto" : w.adapter.name,
        iconUrl: porto ? portoIcon : w.adapter.icon,
        iconBackground: porto ? "#000" : "#fff",
        chainGroup: {
          iconUrl: getWalletNetworkLogo("solana"),
          title: "Solana",
          id: "solana",
        },
        availability: availability(w),
        createConnector: (walletDetailsParams) =>
          createSolanaConnector({
            solanaWallet: w,
            walletDetailsParams,
            connection,
          }),
      })),
  };
};
