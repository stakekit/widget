import { avalanche, mainnet } from "viem/chains";
import { describe, expect, it } from "vitest";

import { walletChainState } from "../../../../src/features/wallet/model/chain-state.ts";
import { disconnectedNormalizedWalletState } from "../../../../src/services/wallet/wallet-state.ts";
import { connectedWallet, mockConnector } from "../../../support/wallet.ts";

describe("walletChainState", () => {
  it("is the connected wallet's chain and its connector's chains", () => {
    expect(
      walletChainState(
        connectedWallet({ connectorChains: [mainnet, avalanche] })
      )
    ).toEqual({
      selectedChainId: mainnet.id,
      chainIds: [mainnet.id, avalanche.id],
    });
  });

  it("is null without a wallet, or for a connector that cannot switch", () => {
    expect(walletChainState(disconnectedNormalizedWalletState)).toBeNull();
    const { switchChain: _cannotSwitch, ...connector } = mockConnector;
    expect(
      walletChainState({ ...connectedWallet(), connector: { ...connector } })
    ).toBeNull();
  });
});
