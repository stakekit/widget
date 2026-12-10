import { createConnector } from "@wagmi/core";
import { Array as EArray } from "effect";

import type { Chain, WalletList } from "../../../wallet-descriptors.ts";

export const passCorrectChainsToWallet =
  (
    wallet: WalletList[number]["wallets"][number],
    chains: Chain[]
  ): WalletList[number]["wallets"][number] =>
  (props) => {
    const w = wallet(props);

    return {
      ...w,
      createConnector: (walletDetails) =>
        createConnector((config) =>
          w.createConnector(walletDetails)({
            ...config,
            chains: EArray.isArrayNonEmpty(chains) ? chains : config.chains,
          })
        ),
    };
  };
