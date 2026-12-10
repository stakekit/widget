"use client";

// Defines <yield-widget> on import, before React renders it, so React sets
// the Host Configuration as properties.
import "@stakekit/widget/define";
import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetElement,
  type YieldWidgetEventMap,
} from "@stakekit/widget";
import { useMemo, useRef, useState } from "react";

import { demoWallet } from "./demo-wallet.ts";

type ChainState = YieldWidgetEventMap["yield-chain-state"]["detail"];

export const Widget = () => {
  const widget = useRef<YieldWidgetElement>(null);
  const [walletChain, setWalletChain] = useState<SupportedSKChainIds>(
    EvmChainIds.Ethereum
  );
  const [chainState, setChainState] = useState<ChainState | null>(null);
  // The host wallet follows the chain the widget switches it to.
  const wallet = useMemo(
    () => demoWallet(walletChain, setWalletChain),
    [walletChain]
  );

  return (
    <main>
      <label>
        Wallet network{" "}
        <select
          value={chainState?.selectedChainId ?? ""}
          onChange={(event) =>
            widget.current?.switchChain(Number(event.target.value))
          }
        >
          {chainState?.chainIds.map((chainId) => (
            <option key={chainId} value={chainId}>
              {chainId}
            </option>
          ))}
        </select>
      </label>
      <yield-widget
        ref={widget}
        apiKey={process.env.NEXT_PUBLIC_API_KEY ?? ""}
        layout="dashboard"
        appearance={{ colorScheme: "dark" }}
        externalProviders={wallet}
        onyield-chain-state={(event) => setChainState(event.detail)}
        onyield-track={(event) => console.log("track", event.detail)}
        onyield-page-view={(event) => console.log("page view", event.detail)}
      >
        <button
          slot="footer"
          type="button"
          onClick={() => widget.current?.openHelp("getInTouch")}
        >
          Contact support
        </button>
      </yield-widget>
    </main>
  );
};
