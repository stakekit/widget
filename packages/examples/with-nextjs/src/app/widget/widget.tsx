"use client";

import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetElement,
  type YieldWidgetEventDetails,
} from "@stakekit/widget";
// Defines <yield-widget> on import.
import { YieldWidget } from "@stakekit/widget-react";
import { useMemo, useRef, useState } from "react";

import { demoWallet } from "./demo-wallet.ts";

type ChainState = YieldWidgetEventDetails["chainState"];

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
      <YieldWidget
        ref={widget}
        apiKey={process.env.NEXT_PUBLIC_API_KEY ?? ""}
        layout="dashboard"
        appearance={{ colorScheme: "dark" }}
        externalProviders={wallet}
        onChainState={setChainState}
        onTrack={(detail) => console.log("track", detail)}
        onPageView={(detail) => console.log("page view", detail)}
        footer={
          <button
            type="button"
            onClick={() => widget.current?.openHelp("getInTouch")}
          >
            Contact support
          </button>
        }
      />
    </main>
  );
};
