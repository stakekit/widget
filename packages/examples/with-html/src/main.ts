// Defines <yield-widget> on import.
import "@stakekit/widget/define";
import { EvmChainIds, type SupportedSKChainIds } from "@stakekit/widget";

import { demoWallet } from "./demo-wallet.ts";

const widget = document.querySelector("yield-widget");
const networks = document.querySelector<HTMLSelectElement>("#wallet-network");
const support = document.querySelector("#contact-support");
if (!widget || !networks || !support) throw new Error("Missing host markup");

// The host wallet follows the chain the widget switches it to.
const connectWallet = (chainId: SupportedSKChainIds) => {
  widget.update({ externalProviders: demoWallet(chainId, connectWallet) });
};

widget.config = {
  apiKey: import.meta.env.VITE_API_KEY ?? "",
  layout: "dashboard",
  appearance: { colorScheme: "dark" },
  externalProviders: demoWallet(EvmChainIds.Ethereum, connectWallet),
};

widget.addEventListener("yield-chain-state", ({ detail }) => {
  networks.replaceChildren(
    ...detail.chainIds.map(
      (chainId) =>
        new Option(
          String(chainId),
          String(chainId),
          false,
          chainId === detail.selectedChainId
        )
    )
  );
});
widget.addEventListener("yield-track", ({ detail }) => {
  console.log("track", detail);
});
widget.addEventListener("yield-page-view", ({ detail }) => {
  console.log("page view", detail);
});

networks.addEventListener("change", () => {
  widget.switchChain(Number(networks.value));
});
support.addEventListener("click", () => {
  widget.openHelp("getInTouch");
});
