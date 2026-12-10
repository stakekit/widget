import type { Network } from "../../../../domain/network/network.ts";
import { isWalletNetwork } from "../../../../domain/wallet/network.ts";
import type { WidgetConfig } from "../../../config/widget-config-model.ts";
import { getWalletNetworkLogo } from "./assets.ts";

export const getVariantNetworkUrl = ({
  chainIconMapping,
  network,
}: {
  readonly chainIconMapping: WidgetConfig["chainIconMapping"];
  readonly network: Network;
}) => {
  const getMappedNetwork = () => {
    if (!isWalletNetwork(network)) return undefined;
    if (typeof chainIconMapping === "function") {
      return chainIconMapping(network);
    }

    return chainIconMapping?.[network];
  };

  return getMappedNetwork() || getWalletNetworkLogo(network);
};
