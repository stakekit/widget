import type { Network } from "../../../../domain/network/network.ts";
import { networkLogoUrl } from "../../../../shared/assets/network-logo.ts";
import { config } from "../../../../shared/config/widget-defaults.ts";

export const getWalletNetworkLogo = (network: Network) =>
  networkLogoUrl(network);

export const getWalletTokenLogo = (tokenName: string) =>
  `${config.assetsUrl}/tokens/${tokenName}.svg`;

export const walletImages = {
  bitget: `${config.assetsUrl}/widget/bitget.png`,
  ledgerLogo: `${config.assetsUrl}/widget/ledger-logo.svg`,
  wcLogo: `${config.assetsUrl}/widget/wc-logo.svg`,
} as const;
