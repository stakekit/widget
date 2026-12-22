import { describe, expect, expectTypeOf, it } from "vitest";

import {
  EvmChainIds,
  MiscChainIds,
  SubstrateChainIds,
  type SupportedSKChainIds,
} from "../../../src/domain/wallet/contract.ts";
import {
  getProtocolChainIdentity,
  getWalletProtocolFamily,
  getWalletRoutingId,
  isWalletNetwork,
  WalletNetwork,
  walletCosmosNetworks,
} from "../../../src/domain/wallet/network.ts";
import type { SupportedSKChainIds as PublicSupportedSKChainIds } from "../../../src/public-api/types.ts";
import { miscChainsMap } from "../../../src/services/wallet/internal/adapters/configured-chains.ts";
import { registryIdsToSKCosmosNetworks } from "../../../src/services/wallet/internal/adapters/cosmos/chains/chain-registry.ts";
import { evmChainsMap } from "../../../src/services/wallet/internal/adapters/evm/chains.ts";
import { substrateChainsMap } from "../../../src/services/wallet/internal/adapters/substrate/chains.ts";

const enumName = (network: string) =>
  network
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

const adapterChainIds = (
  chains: Record<string, { readonly wagmiChain: { readonly id: number } }>
) =>
  Object.fromEntries(
    Object.entries(chains).map(([network, chain]) => [
      enumName(network),
      chain.wagmiChain.id,
    ])
  );

const declaredChainIds = (chainIds: Record<string, string | number>) =>
  Object.fromEntries(
    Object.entries(chainIds).filter(([, value]) => typeof value === "number")
  );

describe("Wallet Network chain IDs", () => {
  it("publishes exhaustive wallet Domain chain-ID constants", () => {
    expect(EvmChainIds).not.toHaveProperty(String(EvmChainIds.Arbitrum));
    expect(SubstrateChainIds).not.toHaveProperty(
      String(SubstrateChainIds.Polkadot)
    );
    expect(MiscChainIds).not.toHaveProperty(String(MiscChainIds.Solana));
    expect(MiscChainIds).not.toHaveProperty("Stellar");
    expect(MiscChainIds).not.toHaveProperty("StellarTestnet");
    expectTypeOf<PublicSupportedSKChainIds>().toEqualTypeOf<SupportedSKChainIds>();
  });

  it("projects routing and native identity facts from every Wallet Network", () => {
    expect(WalletNetwork.literals).not.toContain("stellar-testnet");
    expect(isWalletNetwork("stellar-testnet")).toBe(false);
    expect(getProtocolChainIdentity("arbitrum")).toEqual({
      type: "evm",
      chainId: 42_161,
    });
    expect(getWalletRoutingId("cosmos")).toBe("cosmoshub-4");
    expect(getProtocolChainIdentity("cosmos")).toEqual({
      type: "cosmos",
      chainId: "cosmoshub-4",
    });
    expect(getProtocolChainIdentity("polkadot")).toEqual({
      type: "substrate",
      genesisHash:
        "0x68d56f15f85d3136970ec16946040bc1752654e906147f7e43e9d539d7c3de2f",
    });
    expect(getProtocolChainIdentity("solana")).toEqual({
      type: "unmodelled",
    });
    expect(getWalletProtocolFamily("solana")).toBe("solana");
    expect(getWalletRoutingId("stellar")).toBe(148);
    expect(getProtocolChainIdentity("stellar")).toEqual({
      type: "stellar",
      networkPassphrase: "Public Global Stellar Network ; September 2015",
    });
    expect(getWalletProtocolFamily("stellar")).toBe("stellar");

    expect(
      WalletNetwork.literals.map((network) => getWalletProtocolFamily(network))
    ).not.toContain("misc");
    expect(walletCosmosNetworks).toContain("mantra");
  });

  it("keeps EVM public IDs aligned with adapter metadata", () => {
    expect(adapterChainIds(evmChainsMap)).toEqual(
      declaredChainIds(EvmChainIds)
    );
  });

  it("keeps Substrate public IDs aligned with adapter metadata", () => {
    expect(adapterChainIds(substrateChainsMap)).toEqual(
      declaredChainIds(SubstrateChainIds)
    );
  });

  it("keeps miscellaneous public IDs aligned with adapter metadata", () => {
    const publicIds = declaredChainIds(MiscChainIds);
    const adapterIds = adapterChainIds(miscChainsMap);

    expect(
      Object.fromEntries(
        Object.entries(adapterIds).filter(([name]) => name in publicIds)
      )
    ).toEqual(publicIds);
  });

  it("uses Wallet Routing IDs in adapter chain metadata", () => {
    const adapterChains = {
      ...evmChainsMap,
      ...miscChainsMap,
      ...substrateChainsMap,
    };

    for (const [network, configuration] of Object.entries(adapterChains)) {
      expect(configuration.wagmiChain.id).toBe(
        getWalletRoutingId(network as keyof typeof adapterChains)
      );
    }
    expect(miscChainsMap.solana.protocolFamily).toBe("solana");
  });

  it("derives Cosmos registry reverse lookups from native identities", () => {
    const registryIdsToNetworks = registryIdsToSKCosmosNetworks;

    expect(Object.keys(registryIdsToNetworks)).toHaveLength(
      walletCosmosNetworks.length
    );
    for (const network of walletCosmosNetworks) {
      const identity = getProtocolChainIdentity(network);
      expect(registryIdsToNetworks[identity.chainId]).toBe(network);
    }
  });
});
