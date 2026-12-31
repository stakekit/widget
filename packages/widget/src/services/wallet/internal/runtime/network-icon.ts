import { Struct } from "effect";

import type { WalletNetwork } from "../../../../domain/wallet/network.ts";
import type { WidgetConfig } from "../../../config/widget-config-model.ts";
import type { Chain } from "../../wallet-descriptors.ts";

/** `chain` with the icon the host mapped its network to, if any. */
export const withHostIcon = (
  {
    network,
    wagmiChain,
  }: Readonly<{ network: WalletNetwork; wagmiChain: Chain }>,
  chainIconMapping: WidgetConfig["chainIconMapping"]
): Chain => {
  const iconUrl =
    typeof chainIconMapping === "function"
      ? chainIconMapping(network)
      : chainIconMapping?.[network];
  return iconUrl
    ? { ...Struct.omit(wagmiChain, ["iconBackground"]), iconUrl }
    : wagmiChain;
};
