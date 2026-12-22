import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  type WalletNetworkRecovery,
  walletNetworkRecovery,
} from "../../../services/wallet/wallet-choices.ts";
import { EmptyState, Notice, Stack } from "../../../ui/index.ts";
import { networkNames, type WalletShare } from "../../wallet/index.ts";
import {
  ConnectWalletState,
  DisconnectButton,
  makeNetworkRecovery,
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

/** A connected wallet's other networks, or another wallet when it has none. */
const OtherNetworks = makeNetworkRecovery(
  (
    h,
    { translator, recovery, canDisconnect, switching, failed, onSwitch, picker }
  ) => {
    const { t } = translator;
    return Stack(h, { grow: true }).children(
      failed &&
        Notice(h, {
          tone: "danger",
          title: t("wallet_modal.confirm_error"),
          body: t("wallet_modal.unsupported_network.switch_error"),
        }),
      EmptyState(h, {
        fill: true,
        icon: "LayersIcon",
        title: t("details.no_yields.on_network"),
        body: wayOut(translator, recovery, canDisconnect),
        testId,
        action:
          recovery._tag === "SwitchChain"
            ? {
                label: t("wallet_modal.unsupported_network.switch"),
                loading: switching,
                onPress: onSwitch,
              }
            : undefined,
      }).children(
        recovery._tag === "Unavailable" &&
          canDisconnect &&
          DisconnectButton(h, { key: "disconnect", props: { size: "md" } })
      ),
      picker
    );
  }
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
  const { t } = translator;
  if (connection.status !== "connected") {
    return ConnectWalletState(h, {
      key: "no-yields",
      props: { title: t("details.no_yields.title"), testId },
    });
  }
  const recovery = walletNetworkRecovery(
    connection,
    (chainId) => chainId !== connection.chain.id,
    initialChain
  );
  if (pickerBeside && recovery._tag === "SwitchChain") {
    return EmptyState(h, {
      fill: true,
      icon: "LayersIcon",
      title: t("details.no_yields.on_network"),
      body: t("details.no_yields.switch_network"),
      testId,
    });
  }
  return OtherNetworks(h, {
    key: "no-yields",
    props: { recovery, canDisconnect: choices.canDisconnect },
  });
};
