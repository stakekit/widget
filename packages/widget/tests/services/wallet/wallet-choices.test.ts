import { avalanche, mainnet, optimism } from "viem/chains";
import { describe, expect, it } from "vitest";

import { walletChoices } from "../../../src/services/wallet/wallet-choices.ts";
import { disconnectedNormalizedWalletState } from "../../../src/services/wallet/wallet-state.ts";
import {
  connectedWallet,
  mockConnector,
  rawConnector,
  unsupportedWallet,
} from "../../support/wallet.ts";

describe("Wallet choices", () => {
  it("gives the host the wallet's networks in the connector's order", () => {
    expect(
      walletChoices(
        connectedWallet({ connectorChains: [mainnet, optimism, avalanche] })
      ).host
    ).toEqual({
      selectedChainId: mainnet.id,
      chainIds: [mainnet.id, optimism.id, avalanche.id],
    });
  });

  it("gives the host no switch without a connected, switchable wallet", () => {
    const { switchChain: _cannotSwitch, ...connector } = mockConnector;
    expect(walletChoices(disconnectedNormalizedWalletState).host).toBeNull();
    expect(walletChoices({ ...connectedWallet(), connector }).host).toBeNull();
    expect(walletChoices(unsupportedWallet()).host).toBeNull();
  });

  it("tells a raw host no chain state", () => {
    expect(
      walletChoices({
        ...connectedWallet({ connectorChains: [mainnet, optimism] }),
        connector: rawConnector,
      }).host
    ).toBeNull();
  });
});
