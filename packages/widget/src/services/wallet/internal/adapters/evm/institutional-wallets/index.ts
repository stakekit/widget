import { createStore } from "mipd";

import { evmChainGroup } from "../../../../../../services/wallet/evm-chain-group.ts";
import type { Chain, WalletList } from "../../../../wallet-descriptors.ts";
import safeWalletIcon from "../icons/safe-wallet.svg";
import {
  announcedWalletAvailability,
  failWhenProviderMissing,
} from "../injected-availability.ts";
import { injectedConnector } from "../injected-connector.ts";
import { passCorrectChainsToWallet } from "../utils.ts";
import { type EvmWallets, injectedWallet } from "../wallets.ts";
import bitGoIcon from "./custom-wallet-icons/bitgo.svg";
import { cactusIcon } from "./custom-wallet-icons/cactus-icon.ts";
import finoaIcon from "./custom-wallet-icons/finoa.svg";
import { fireblocksIcon } from "./custom-wallet-icons/fireblocks-icon.ts";
import { mpcVaultIcon } from "./custom-wallet-icons/mpcvault-icon.ts";
import utilIcon from "./custom-wallet-icons/utila.svg";

type CommonWalletOptions = Pick<
  ReturnType<WalletList[number]["wallets"][number]>,
  "iconUrl" | "id" | "name" | "rdns" | "iconBackground" | "chainGroup"
>;

const bitgoWallet: CommonWalletOptions = {
  iconUrl: bitGoIcon,
  id: "bitgo",
  name: "BitGo",
  rdns: "com.bitgo.wallet",
  iconBackground: "#010E1B",
  chainGroup: evmChainGroup,
};

const fireblocksWallet: CommonWalletOptions = {
  iconUrl: fireblocksIcon,
  id: "fireblocks",
  name: "Fireblocks",
  rdns: "com.fireblocks.wallet",
  iconBackground: "#131A2D",
  chainGroup: evmChainGroup,
};

const cactusWallet: CommonWalletOptions = {
  iconUrl: cactusIcon,
  id: "cactus",
  name: "Cactus",
  rdns: "com.cactus.wallet",
  iconBackground: "#FFF",
  chainGroup: evmChainGroup,
};

const mpcVaultWallet: CommonWalletOptions = {
  iconUrl: mpcVaultIcon,
  id: "mpc-vault",
  name: "MPC Vault",
  rdns: "com.mpcvault.wallet",
  iconBackground: "#1A1A1A",
  chainGroup: evmChainGroup,
};

const utilaWallet: CommonWalletOptions = {
  iconUrl: utilIcon,
  id: "utila",
  name: "Utila",
  rdns: "com.utila.wallet",
  iconBackground: "#FFF",
  chainGroup: evmChainGroup,
};

const finoaWallet: CommonWalletOptions = {
  iconUrl: finoaIcon,
  id: "finoa",
  name: "Finoa",
  rdns: "com.finoa.wallet",
  iconBackground: "#FFF",
  chainGroup: evmChainGroup,
};

const safeWalletWC: CommonWalletOptions = {
  iconUrl: safeWalletIcon,
  id: "safe",
  name: "Safe",
  rdns: "app.safe",
  iconBackground: "#12FF80",
  chainGroup: evmChainGroup,
};

export type InstitutionalWallets = {
  primaryWallets: WalletList[number]["wallets"];
  otherWallets: WalletList[number]["wallets"];
};

export const createInstitutionalWallets = (
  evmChains: Chain[],
  wallets: EvmWallets
): InstitutionalWallets => {
  // Institutional extensions announce themselves over EIP-6963; the store keeps
  // listening, so detection sees extensions that appear after bootstrap.
  const store = createStore();
  const announcedProvider = (rdns: string) =>
    store.findProvider({ rdns })?.provider;

  const institutionalExtension =
    ({
      icon,
      id,
      installUrl,
      name,
      rdns,
      wallet,
    }: {
      readonly icon: string;
      readonly id: string;
      readonly installUrl: string;
      readonly name: string;
      readonly rdns: string;
      readonly wallet: CommonWalletOptions;
    }): WalletList[number]["wallets"][number] =>
    () => ({
      ...wallet,
      id,
      name: store.findProvider({ rdns })?.info.name ?? name,
      rdns,
      availability: announcedWalletAvailability({ installUrl, rdns, store }),
      createConnector: (walletDetails) => (config) => ({
        ...walletDetails,
        ...failWhenProviderMissing(
          id,
          injectedConnector({
            target: {
              id,
              name,
              provider: () => announcedProvider(rdns),
              icon: store.findProvider({ rdns })?.info.icon ?? icon,
            },
          })
        )(config),
      }),
    });

  const fireblocksExtWallet = institutionalExtension({
    icon: fireblocksIcon,
    id: "fireblocks",
    installUrl:
      "https://chromewebstore.google.com/detail/fireblocks-defi-extension/mpmfkenmdhemcjnkfndoiagglhpenolg",
    name: "Fireblocks",
    rdns: "com.fireblocks",
    wallet: fireblocksWallet,
  });
  const mpcVaultExtWallet = institutionalExtension({
    icon: mpcVaultIcon,
    id: "mpcvaultPlugin",
    installUrl:
      "https://chromewebstore.google.com/detail/mpcvault/jgfmfplofjigjfokigdiaiibhonfnedj",
    name: "MPCVault",
    rdns: "com.mpcvault.console",
    wallet: mpcVaultWallet,
  });
  const cactusLinkWallet = institutionalExtension({
    icon: cactusIcon,
    id: "cactusLink",
    installUrl:
      "https://chromewebstore.google.com/detail/cactus-link/chiilpgkfmcopocdffapngjcbggdehmj",
    name: "Cactus Link",
    rdns: "com.mycactus",
    wallet: cactusWallet,
  });

  const walletConnectWallets: WalletList[number]["wallets"] = [
    utilaWallet,
    finoaWallet,
    bitgoWallet,
    safeWalletWC,
  ].map((w) =>
    passCorrectChainsToWallet(
      (props) => ({
        ...wallets.walletConnectWallet(props),
        ...w,
        id: `${w.id}-wc`,
        rdns: `${w.rdns}-wc`,
      }),
      evmChains
    )
  );

  const primaryWallets: WalletList[number]["wallets"] = [
    ...[
      fireblocksExtWallet,
      mpcVaultExtWallet,
      cactusLinkWallet,
      wallets.ledgerWallet,
    ].map((w) => passCorrectChainsToWallet(w, evmChains)),
    ...walletConnectWallets,
  ];

  const otherWallets: WalletList[number]["wallets"] = [
    wallets.metaMaskWallet,
    wallets.walletConnectWallet,
    wallets.coinbaseWallet,
    injectedWallet,
  ].map((w) => passCorrectChainsToWallet(w, evmChains));

  return {
    primaryWallets,
    otherWallets,
  };
};
