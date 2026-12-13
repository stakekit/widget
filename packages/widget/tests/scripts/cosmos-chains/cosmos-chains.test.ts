import { describe, expect, it } from "vitest";

import {
  buildCosmosChains,
  buildKeplrChainInfos,
} from "../../../scripts/cosmos-chains/cosmos-chains.ts";
import { walletCosmosNetworks } from "../../../src/domain/wallet/network.ts";
import { cosmosChains } from "../../../src/generated/cosmos-chains.ts";
import { keplrChainInfos } from "../../../src/generated/keplr-chain-infos.ts";
import { registryIdsToSKCosmosNetworks } from "../../../src/services/wallet/internal/adapters/cosmos/chains/chain-registry.ts";

describe("Cosmos chain data", () => {
  it("is what the pinned chain registry builds (run `pnpm gen:cosmos-chains`)", () => {
    expect(cosmosChains).toEqual(buildCosmosChains());
    expect(keplrChainInfos).toEqual(buildKeplrChainInfos());
  });

  it("gives each supported network the registry lists one wallet chain", () => {
    const chainIds = buildCosmosChains().map((chain) => chain.chainId);

    expect(new Set(chainIds).size).toBe(chainIds.length);
    for (const chainId of chainIds) {
      expect(walletCosmosNetworks).toContain(
        registryIdsToSKCosmosNetworks[chainId]
      );
    }
    expect(chainIds).toEqual(
      expect.arrayContaining([
        "cosmoshub-4",
        "osmosis-1",
        "mantra-1",
        "irishub-2",
      ])
    );
    // Chains the registry marks killed have no wallet chain.
    expect(chainIds).not.toContain("comdex-1");
  });

  it("names and pictures a wallet chain from the registry", () => {
    expect(
      buildCosmosChains().find((chain) => chain.chainId === "mantra-1")
    ).toEqual({
      chainId: "mantra-1",
      chainName: "mantrachain",
      pickerName: "Mantra",
      logoUrl:
        "https://raw.githubusercontent.com/cosmos/chain-registry/master/mantrachain/images/OM-Prim-Col.png",
      rpcUrls: expect.arrayContaining(["https://rpc.mantrachain.io"]),
    });
  });

  it("suggests MANTRA with its Ethereum keys and token", () => {
    expect(buildKeplrChainInfos()["mantra-1"]).toMatchObject({
      bip44: { coinType: 60 },
      stakeCurrency: { coinMinimalDenom: "amantra", coinDecimals: 18 },
      features: expect.arrayContaining(["eth-address-gen", "eth-key-sign"]),
    });
  });
});
