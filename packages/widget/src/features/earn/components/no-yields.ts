import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  type WalletNetworkRecovery,
  walletNetworkRecovery,
} from "../../../services/wallet/wallet-choices.ts";
import { EmptyState } from "../../../ui/index.ts";
import { networkNames, type WalletShare } from "../../wallet/index.ts";
import {
  ConnectWalletState,
  makeNetworkRecoveryState,
} from "../../wallet/views.ts";

const testId = "earn-no-yields";

const wayOut = (
  { t }: Translator,
  recovery: WalletNetworkRecovery,
  canDisconnect: boolean
) => {
  switch (recovery._tag) {
    case "SwitchChain":
      return t("details.no_yields.switch_network");
    case "SwitchManually":
      return t("details.no_yields.switch_manually", {
        networks: networkNames(recovery.chains),
      });
    case "Connect":
    case "Unavailable":
      return canDisconnect ? t("details.no_yields.other_wallet") : undefined;
  }
};

/** What says there are no yields here, over the way to some. */
const noYieldsHere = (
  translator: Translator,
  recovery: WalletNetworkRecovery,
  canDisconnect: boolean
) =>
  ({
    icon: "LayersIcon",
    title: translator.t("details.no_yields.on_network"),
    body: wayOut(translator, recovery, canDisconnect),
    testId,
  }) as const;

/** A connected wallet's other networks, or another wallet when it has none. */
const OtherNetworks = makeNetworkRecoveryState(
  ({ translator, recovery, canDisconnect }) =>
    noYieldsHere(translator, recovery, canDisconnect)
);

/**
 * Stands in for Earn's form when the Earn Catalog is empty: the wallet's
 * other networks, or connecting one. A wallet on a network the Widget does not
 * support gets its own way back instead.
 */
export const NoYields = <M>(
  h: Html.H<M>,
  {
    wallet: { choices, connection },
    initialChain,
    pickerBeside,
    translator,
  }: Readonly<{
    wallet: WalletShare;
    /** The network the host starts on, offered first. */
    initialChain: number | undefined;
    /** The page already shows a network picker, such as the host's. */
    pickerBeside: boolean;
    translator: Translator;
  }>
) => {
  if (connection.status !== "connected") {
    return ConnectWalletState(h, {
      key: "no-yields",
      props: { title: translator.t("details.no_yields.title"), testId },
    });
  }
  const recovery = walletNetworkRecovery(
    connection,
    (chainId) => chainId !== connection.chain.id,
    initialChain
  );
  if (pickerBeside && recovery._tag === "SwitchChain") {
    return EmptyState(h, {
      ...noYieldsHere(translator, recovery, choices.canDisconnect),
      fill: true,
    });
  }
  return OtherNetworks(h, {
    key: "no-yields",
    props: { recovery, canDisconnect: choices.canDisconnect },
  });
};
