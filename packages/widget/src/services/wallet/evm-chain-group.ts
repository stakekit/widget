import { getNetworkLogo } from "./network-assets.ts";
import type { WalletChainGroup } from "./wallet-descriptors.ts";

export const evmChainGroup: WalletChainGroup = {
  iconUrl: getNetworkLogo("ethereum"),
  title: "EVM",
  id: "evm",
};
