import { createConnector } from "@wagmi/core";
import { Array as EArray, Effect, Option, Stream } from "effect";
import type { Chain } from "viem/chains";

import { cachedSuccess } from "../../../../../shared/effect/cached-success.ts";
import { isWalletRejection } from "../../../wallet-cancellation.ts";
import type {
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import type { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { WalletConnectProtocol } from "../../platform/wallet-connect-protocol.ts";
import { getWalletNetworkLogo } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { toWagmiAccounts } from "../../wagmi-seam.ts";
import walletConnectIcon from "../evm/icons/wallet-connect.svg";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import {
  followAccounts,
  makeWagmiConnectorEvents,
} from "../wagmi-connector-events.ts";
import { asWidgetConnector } from "../wallet-signer.ts";
import type { SubstrateChain } from "./chains.ts";
import {
  extensionAvailability,
  makeExtensionWallet,
  subwalletExtension,
  talismanExtension,
} from "./extension-wallet.ts";
import { type EncodeSignedExtrinsic, makeSubstrateSigner } from "./signer.ts";
import {
  configMeta,
  connectedChainStorageKey,
  type ExtraProps,
  NoSharedAccountError,
  type StorageItem,
  substrateSigningError,
  type SubstrateWallet,
} from "./substrate-connector-meta.ts";
import { makeSubstrateWalletConnect } from "./substrate-wallet-connect.ts";

const loadExtrinsicEncoder = Effect.tryPromise({
  try: (): Promise<EncodeSignedExtrinsic> =>
    import("./extrinsic-encoding.ts").then(
      (module) => module.encodeSignedExtrinsic
    ),
  catch: substrateSigningError,
});

const createSubstrateConnector = ({
  id,
  name,
  type,
  wallet: makeWallet,
  encodeSignedExtrinsic,
  walletDetailsParams,
  chains,
}: {
  id: string;
  name: string;
  type: string;
  /** Builds this connector's wallet, which reports its own account changes. */
  wallet: (events: {
    readonly onAccountsChanged: () => void;
  }) => SubstrateWallet;
  encodeSignedExtrinsic: Effect.Effect<
    EncodeSignedExtrinsic,
    WalletIntegrationError
  >;
  walletDetailsParams: WalletDetailsParams;
  chains: ReadonlyArray<Chain>;
}) =>
  createConnector<unknown, ExtraProps, StorageItem>((config) => {
    const filteredChains = [...chains];
    const getFirstFilteredChain = () =>
      EArray.head(filteredChains).pipe(
        Option.getOrThrowWith(() => new Error("No supported chains found"))
      );
    // The chain whose approved accounts this connection exposes.
    const state: { chainId: number | undefined } = { chainId: undefined };
    const currentChainId = () => state.chainId ?? getFirstFilteredChain().id;
    const storageKey = connectedChainStorageKey(id);
    const events = makeWagmiConnectorEvents(config.emitter);
    const accounts = followAccounts(events);
    const wallet = makeWallet({
      onAccountsChanged: () => {
        const shared = wallet.getAccounts(currentChainId());
        if (shared.length === 0) {
          state.chainId = undefined;
          // Restoring would ask the user for access again.
          void config.storage?.removeItem(storageKey);
        }
        accounts.reported(shared);
      },
    });

    return {
      ...walletDetailsParams,
      id,
      name,
      type,
      ...asWidgetConnector({
        signer: makeSubstrateSigner({
          currentAddress: () => wallet.getAccounts(currentChainId())[0],
          encodeSignedExtrinsic,
          wallet,
        }),
        releaseListeners: wallet.releaseListeners,
      }),
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        await wallet
          .connect({ isReconnecting: args?.isReconnecting ?? false })
          .catch(async (error: unknown) => {
            // The extension asked, as it no longer allows the site or shares
            // no account with it: only once.
            if (
              args?.isReconnecting &&
              (isWalletRejection(error) ||
                error instanceof NoSharedAccountError)
            )
              await config.storage?.removeItem(storageKey);
            throw error;
          });

        // The requested or restored chain if the wallet approved accounts on
        // it, else the first configured chain it did.
        const preferredChainId = args?.isReconnecting
          ? await config.storage?.getItem(storageKey)
          : args?.chainId;
        const candidates = [
          ...filteredChains.filter((chain) => chain.id === preferredChainId),
          ...filteredChains,
        ];
        for (const chain of candidates) {
          const shared = wallet.getAccounts(chain.id);
          if (shared.length === 0) continue;

          state.chainId = chain.id;
          await config.storage?.setItem(storageKey, chain.id);

          accounts.connected(shared);
          return wagmiConnectResult(args?.withCapabilities, shared, chain.id);
        }

        throw new Error("No accounts found");
      },
      disconnect: async () => {
        state.chainId = undefined;
        accounts.disconnected();
        await config.storage?.removeItem(storageKey);
        await wallet.disconnect();
      },
      getAccounts: async () =>
        toWagmiAccounts(wallet.getAccounts(currentChainId())),
      switchChain: async (chain) => {
        const chainToSwitchTo = filteredChains.find(
          (c) => c.id === chain.chainId
        );

        if (!chainToSwitchTo) throw new Error("Chain not found");

        const shared = wallet.getAccounts(chainToSwitchTo.id);

        if (shared.length === 0) {
          throw new Error("Wallet approved no account on this chain");
        }

        state.chainId = chainToSwitchTo.id;
        accounts.connected(shared);
        config.emitter.emit("change", {
          accounts: toWagmiAccounts(shared),
          chainId: chainToSwitchTo.id,
        });
        await config.storage?.setItem(storageKey, chainToSwitchTo.id);

        return chainToSwitchTo;
      },
      getChainId: async () => currentChainId(),
      isAuthorized: async () =>
        Boolean(await config.storage?.getItem(storageKey)) &&
        (await wallet.canRestore()),
      ...events,
      getProvider: async () => wallet,
      $filteredChains: Stream.succeed(filteredChains),
    };
  });

export const getSubstrateConnectors = ({
  chains,
  walletConnectProtocol,
  runWalletEffect,
}: {
  readonly chains: EArray.NonEmptyReadonlyArray<SubstrateChain>;
  readonly walletConnectProtocol: WalletConnectProtocol;
  readonly runWalletEffect: RunWalletEffect;
}): Effect.Effect<WalletList[number]> =>
  Effect.gen(function* () {
    const encodeSignedExtrinsic = yield* cachedSuccess(loadExtrinsicEncoder);

    return buildSubstrateWalletGroup({
      chains,
      encodeSignedExtrinsic,
      walletConnectProtocol,
      runWalletEffect,
    });
  });

const buildSubstrateWalletGroup = ({
  chains: substrateChains,
  encodeSignedExtrinsic,
  walletConnectProtocol,
  runWalletEffect,
}: {
  chains: EArray.NonEmptyReadonlyArray<SubstrateChain>;
  encodeSignedExtrinsic: Effect.Effect<
    EncodeSignedExtrinsic,
    WalletIntegrationError
  >;
  walletConnectProtocol: WalletConnectProtocol;
  runWalletEffect: RunWalletEffect;
}): WalletList[number] => {
  const chains = substrateChains.map((chain) => chain.wagmiChain);

  const chainGroup = {
    iconUrl: getWalletNetworkLogo("polkadot"),
    title: "Substrate",
    id: "substrate",
  };

  // LunoKit's id for it, which hosts' wallet settings use.
  const walletConnectId = "walletconnect";
  const walletConnectName = "WalletConnect";

  return {
    groupName: "Substrate",
    wallets: [
      () => ({
        id: walletConnectId,
        name: walletConnectName,
        iconUrl: walletConnectIcon,
        iconBackground: "#fff",
        chainGroup,
        availability: { _tag: "Remote" },
        createConnector: (walletDetailsParams) => {
          const createConnectorFn = createSubstrateConnector({
            wallet: ({ onAccountsChanged }) =>
              makeSubstrateWalletConnect({
                chains: substrateChains,
                walletConnectProtocol,
                runWalletEffect,
                onAccountsChanged,
              }),
            encodeSignedExtrinsic,
            id: walletConnectId,
            name: walletConnectName,
            type: configMeta.type,
            walletDetailsParams,
            chains,
          });

          return (config) => ({
            ...createConnectorFn(config),
            ...walletDetailsParams,
          });
        },
      }),
      ...[talismanExtension, subwalletExtension].map(
        (extension): WalletList[number]["wallets"][number] =>
          () => ({
            id: extension.id,
            name: extension.name,
            iconUrl: extension.iconUrl,
            iconBackground: "#fff",
            chainGroup,
            availability: extensionAvailability(extension),
            createConnector: (walletDetailsParams) =>
              createSubstrateConnector({
                wallet: ({ onAccountsChanged }) =>
                  makeExtensionWallet(extension, {
                    onAccountsChanged,
                    runWalletEffect,
                  }),
                encodeSignedExtrinsic,
                id: extension.id,
                name: extension.name,
                type: configMeta.type,
                walletDetailsParams,
                chains,
              }),
          })
      ),
    ],
  };
};
