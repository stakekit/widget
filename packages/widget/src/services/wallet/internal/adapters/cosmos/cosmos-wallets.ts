import type { WalletAddress } from "../../../../../domain/identity/identifiers.ts";
import { keplrChainInfos } from "../../../../../generated/keplr-chain-infos.ts";
import type { Chain, WalletList } from "../../../wallet-descriptors.ts";
import type { WalletConnectProtocol } from "../../platform/wallet-connect-protocol.ts";
import { walletImages } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import type { CosmosChainsMap } from "./chains.ts";
import {
  type CosmosWallet,
  createCosmosConnector,
} from "./cosmos-connector.ts";
import {
  keplrExtension,
  leapExtension,
  makeExtensionWallet,
} from "./extension-wallet.ts";
import { makeCosmosWalletConnectWallet } from "./wallet-connect.ts";

export type CosmosConnectorsOptions = {
  cosmosChainsMap: Partial<CosmosChainsMap>;
  /** Aborts when the Wallet Runtime closes. */
  lifetime: AbortSignal;
  walletConnectProtocol: WalletConnectProtocol;
  runWalletEffect: RunWalletEffect;
  persistPublicKey: (input: {
    readonly address: WalletAddress;
    readonly publicKey: string;
  }) => Promise<void>;
};

/**
 * The Cosmos wallets: the Keplr and Leap extensions, and WalletConnect for
 * mobile wallets over the shared protocol.
 */
export const getCosmosConnectors = ({
  cosmosChainsMap,
  lifetime,
  persistPublicKey,
  walletConnectProtocol,
  runWalletEffect,
}: CosmosConnectorsOptions): WalletList[number] => {
  const wallets: ReadonlyArray<() => CosmosWallet> = [
    ...[keplrExtension, leapExtension].map(
      (extension) => () =>
        makeExtensionWallet(extension, {
          chainInfos: keplrChainInfos,
          lifetime,
          runWalletEffect,
        })
    ),
    () =>
      makeCosmosWalletConnectWallet({
        iconUrl: walletImages.wcLogo,
        runWalletEffect,
        walletConnectProtocol,
      }),
  ];
  const cosmosWagmiChains: Chain[] = Object.values(cosmosChainsMap).map(
    (entry) => entry.wagmiChain
  );

  return {
    groupName: "Cosmos",
    wallets: wallets.map(
      (wallet) => () =>
        createCosmosConnector({
          wallet: wallet(),
          cosmosChainsMap,
          cosmosWagmiChains,
          persistPublicKey,
          runWalletEffect,
        })
    ),
  };
};
