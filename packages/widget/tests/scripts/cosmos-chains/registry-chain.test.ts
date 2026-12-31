import { describe, expect, it } from "vitest";

import {
  decodeRegistryChain,
  nativeAssets,
} from "../../../scripts/cosmos-chains/registry-chain.ts";

const chain = {
  chainName: "evmos",
  chainId: "evmos_9001-2",
  website: "https://evmos.org",
  bech32Prefix: "evmos",
  slip44: 60,
  fees: { feeTokens: [{ denom: "aevmos", fixedMinGasPrice: 1 }] },
  staking: { stakingTokens: [{ denom: "aevmos" }] },
  apis: { rpc: [{ address: "https://rpc.evmos", provider: "Evmos" }] },
};

const evmos = {
  base: "aevmos",
  symbol: "EVMOS",
  display: "evmos",
  denomUnits: [
    { denom: "aevmos", exponent: 0 },
    { denom: "evmos", exponent: 18 },
  ],
  typeAsset: "sdk.coin",
};

describe("Cosmos registry decoding", () => {
  it("keeps the fields the wallets read and drops the rest", () => {
    expect(decodeRegistryChain(chain)).toEqual({
      chainName: "evmos",
      chainId: "evmos_9001-2",
      bech32Prefix: "evmos",
      slip44: 60,
      fees: { feeTokens: [{ denom: "aevmos" }] },
      staking: { stakingTokens: [{ denom: "aevmos" }] },
      apis: { rpc: [{ address: "https://rpc.evmos" }] },
    });
  });

  it("fails on a supported chain the registry describes wrongly", () => {
    expect(() => decodeRegistryChain({ ...chain, slip44: "60" })).toThrow();
    expect(() => decodeRegistryChain({ chainId: "evmos_9001-2" })).toThrow();
  });

  it("reads the chain's native assets and skips the others unread", () => {
    const decoded = decodeRegistryChain(chain);

    expect(
      nativeAssets(decoded, {
        chainName: "evmos",
        assets: [{ base: "ibc/USDC", symbol: 6 }, evmos],
      })
    ).toEqual([
      {
        base: "aevmos",
        symbol: "EVMOS",
        display: "evmos",
        denomUnits: evmos.denomUnits,
      },
    ]);
    expect(nativeAssets(decoded, undefined)).toEqual([]);
  });

  it("reads fee tokens only when the registry prices them", () => {
    const token = (base: string, symbol: string) => ({
      base,
      symbol,
      display: symbol.toLowerCase(),
      denomUnits: [{ denom: symbol.toLowerCase(), exponent: 6 }],
    });
    const usdc = token("ibc/USDC", "USDC");
    const atom = token("ibc/ATOM", "ATOM");
    const decoded = decodeRegistryChain({
      ...chain,
      fees: {
        feeTokens: [
          { denom: "aevmos" },
          { denom: "ibc/USDC", averageGasPrice: 0.1 },
          { denom: "ibc/ATOM" },
        ],
      },
    });

    expect(
      nativeAssets(decoded, { assets: [usdc, atom, evmos] }).map(
        (asset) => asset.base
      )
    ).toEqual(["ibc/USDC", "aevmos"]);
  });

  it("fails on a native asset the registry describes wrongly", () => {
    expect(() =>
      nativeAssets(decodeRegistryChain(chain), {
        chainName: "evmos",
        assets: [{ ...evmos, denomUnits: undefined }],
      })
    ).toThrow();
  });
});
