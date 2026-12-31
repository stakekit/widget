import {
  SolanaMobileWalletAdapterRemoteWalletName,
  SolanaMobileWalletAdapterWalletName,
} from "@solana-mobile/wallet-adapter-mobile";
import {
  WalletNotReadyError,
  WalletPublicKeyError,
  WalletReadyState,
} from "@solana/wallet-adapter-base";
import type { Connection, PublicKey } from "@solana/web3.js";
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
import {
  connectBesideSdkDialogs,
  type SdkDialogOptions,
} from "../sdk-dialogs.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import {
  followAccounts,
  makeWagmiConnectorEvents,
} from "../wagmi-connector-events.ts";
import { asWidgetConnector } from "../wallet-signer.ts";
import { asSolanaConnectRejection, makeSolanaSigner } from "./signer.ts";
import {
  type ExtraProps,
  extensionInstallUrls,
  type StorageItem,
} from "./solana-connector-meta.ts";

/**
 * The elements the Mobile Wallet Adapter's SDK shows its dialogs in: the
 * local network permission, its steps and refusal, the pairing code, the wait
 * for the app, and errors.
 */
const mobileWalletDialogs = [
  "mobile-wallet-adapter-error-modal",
  "mobile-wallet-adapter-loading-spinner",
  "mobile-wallet-adapter-local-connection-modal",
  "mobile-wallet-adapter-loopback-blocked-modal",
  "mobile-wallet-adapter-loopback-permission-modal",
  "mobile-wallet-adapter-remote-connection-modal",
].join(",");

/** The adapters of that SDK: the widget's own, or one the host registered. */
const mobileWalletNames: ReadonlySet<string> = new Set([
  SolanaMobileWalletAdapterWalletName,
  SolanaMobileWalletAdapterRemoteWalletName,
]);

const createSolanaConnector = ({
  solanaWallet,
  walletDetailsParams,
  connection,
  dialogs,
}: {
  dialogs: SdkDialogOptions;
  solanaWallet: SolanaWalletDescriptor;
  walletDetailsParams: WalletDetailsParams;
  connection: Connection;
}) =>
  createConnector<unknown, ExtraProps, StorageItem>((config) => {
    const { adapter } = solanaWallet;
    const events = makeWagmiConnectorEvents(config.emitter);
    const accounts = followAccounts(events);
    // Adapters announce another account as a new connect.
    const onConnect = (publicKey: PublicKey) =>
      accounts.reported([publicKey.toBase58()]);
    const onDisconnect = () => accounts.reported([]);
    const onError = (error: unknown) => {
      // Phantom reports a switch to an account the site may not see only as
      // this error, and its adapter keeps the previous account.
      if (!(error instanceof WalletPublicKeyError)) return;
      onDisconnect();
      void adapter.disconnect().catch(() => undefined);
    };
    adapter.on("connect", onConnect);
    adapter.on("disconnect", onDisconnect);
    adapter.on("error", onError);
    return {
      ...walletDetailsParams,
      isSolanaConnector: true,
      solanaAdapter: solanaWallet.adapter,
      solanaAdapterSource: solanaWallet.source,
      id: solanaWallet.adapter.name,
      name: solanaWallet.adapter.name,
      type: solanaWallet.adapter.name,
      showQrModal: false,
      ...asWidgetConnector({
        signer: makeSolanaSigner({ adapter, connection }),
        releaseListeners: () => {
          adapter.off("connect", onConnect);
          adapter.off("disconnect", onDisconnect);
          adapter.off("error", onError);
        },
      }),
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
        const connecting = mobileWalletNames.has(walletId)
          ? connectBesideSdkDialogs(dialogs, mobileWalletDialogs, () =>
              adapter.connect()
            )
          : adapter.connect();
        await connecting.catch((error: unknown) => {
          if (error instanceof WalletNotReadyError) {
            throw new WalletNotAvailableError({ walletId });
          }
          throw asSolanaConnectRejection(error);
        });

        const address = solanaWallet.adapter.publicKey?.toBase58();
        if (!address) throw new Error("No account found");

        accounts.connected([address]);
        return wagmiConnectResult(args?.withCapabilities, [address], solana.id);
      },
      disconnect: async () => {
        await config.storage?.setItem("solana.disconnected", true);
        accounts.disconnected();
        await adapter.disconnect();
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

      ...events,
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
  runWalletEffect,
  walletModal,
}: {
  wallets: ReadonlyArray<SolanaWalletDescriptor>;
  connection: Connection;
  walletCatalogue: HostProfile["walletCatalogue"];
} & SdkDialogOptions): WalletList[number] => {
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
            dialogs: { runWalletEffect, walletModal },
          }),
      })),
  };
};
