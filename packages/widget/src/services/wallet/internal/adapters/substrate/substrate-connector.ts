import type { SignerPayloadJSON } from "@polkadot/types/types";
import { createConnector } from "@wagmi/core";
import { Array as EArray, Effect, Option, Stream } from "effect";
import { Hex } from "effect/encoding";
import type { Chain } from "viem/chains";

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
import { makeWagmiConnectorEvents } from "../wagmi-connector-events.ts";
import type { SubstrateChain } from "./chains.ts";
import {
  extensionAvailability,
  makeExtensionWallet,
  subwalletExtension,
  talismanExtension,
} from "./extension-wallet.ts";
import type { encodeSignedExtrinsic } from "./extrinsic-encoding.ts";
import {
  configMeta,
  type ExtraProps,
  type StorageItem,
  substrateSigningError,
  type SubstrateWallet,
} from "./substrate-connector-meta.ts";
import { makeSubstrateWalletConnect } from "./substrate-wallet-connect.ts";

type EncodeSignedExtrinsic = typeof encodeSignedExtrinsic;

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
  /** Builds this connector's wallet; `onDisconnect` reports a wallet-side end. */
  wallet: (events: { readonly onDisconnect: () => void }) => SubstrateWallet;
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
    const wallet = makeWallet({
      onDisconnect: () => {
        state.chainId = undefined;
        config.emitter.emit("disconnect");
      },
    });
    const currentChainId = () => state.chainId ?? getFirstFilteredChain().id;

    return {
      ...walletDetailsParams,
      id,
      name,
      type,
      signTransaction: (payload: {
        tx: SignerPayloadJSON;
        metadataRpc: string;
      }) =>
        wallet
          .signPayload({
            ...payload.tx,
            withSignedTransaction: true,
          })
          .pipe(
            Effect.flatMap((res) => {
              if (res.signedTransaction) {
                return Effect.succeed(
                  typeof res.signedTransaction === "string"
                    ? res.signedTransaction
                    : `0x${Hex.encode(res.signedTransaction)}`
                );
              }

              return encodeSignedExtrinsic.pipe(
                Effect.flatMap((encode) =>
                  Effect.try({
                    try: () =>
                      encode({
                        metadataRpc: payload.metadataRpc,
                        signature: res.signature,
                        tx: payload.tx,
                      }),
                    catch: substrateSigningError,
                  })
                )
              );
            })
          ),
      connect: async (args) => {
        config.emitter.emit("message", { type: "connecting" });

        await wallet.connect({
          isReconnecting: args?.isReconnecting ?? false,
        });

        // The requested chain if the wallet approved accounts on it, else the
        // first configured chain it did.
        const candidates = [
          ...filteredChains.filter((chain) => chain.id === args?.chainId),
          ...filteredChains,
        ];
        for (const chain of candidates) {
          const accounts = await wallet.getAccounts(chain.id);
          if (accounts.length === 0) continue;

          state.chainId = chain.id;
          await config.storage?.removeItem("substrate.disconnected");
          await config.storage?.setItem("substrate.lastConnectedId", id);

          return wagmiConnectResult(args?.withCapabilities, accounts, chain.id);
        }

        throw new Error("No accounts found");
      },
      disconnect: async () => {
        state.chainId = undefined;
        await config.storage?.setItem("substrate.disconnected", true);
        await config.storage?.removeItem("substrate.lastConnectedId");
        await wallet.disconnect();
      },
      getAccounts: () =>
        wallet.getAccounts(currentChainId()).then(toWagmiAccounts),
      switchChain: async (chain) => {
        const chainToSwitchTo = filteredChains.find(
          (c) => c.id === chain.chainId
        );

        if (!chainToSwitchTo) throw new Error("Chain not found");

        const accounts = await wallet.getAccounts(chainToSwitchTo.id);

        if (accounts.length === 0) {
          throw new Error("Wallet approved no account on this chain");
        }

        state.chainId = chainToSwitchTo.id;
        config.emitter.emit("change", {
          accounts: toWagmiAccounts(accounts),
          chainId: chainToSwitchTo.id,
        });

        return chainToSwitchTo;
      },
      getChainId: async () => currentChainId(),
      isAuthorized: async () => {
        const isDisconnected = await config.storage?.getItem(
          "substrate.disconnected"
        );

        if (isDisconnected) return false;

        const lastConnectedId = await config.storage?.getItem(
          "substrate.lastConnectedId"
        );

        return lastConnectedId === id && (await wallet.canRestore());
      },
      ...makeWagmiConnectorEvents(config.emitter),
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
    const encodeSignedExtrinsic = yield* Effect.cached(loadExtrinsicEncoder);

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

  // Keeps the id LunoKit's WalletConnect connector used, so stored
  // `substrate.lastConnectedId` values keep restoring.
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
            wallet: ({ onDisconnect }) =>
              makeSubstrateWalletConnect({
                chains: substrateChains,
                walletConnectProtocol,
                runWalletEffect,
                onDisconnect,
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
                wallet: () =>
                  makeExtensionWallet(extension, { runWalletEffect }),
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
