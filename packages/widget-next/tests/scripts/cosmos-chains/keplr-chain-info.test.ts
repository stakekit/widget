import { describe, expect, it } from "vitest";

import { toKeplrChainInfo } from "../../../scripts/cosmos-chains/keplr-chain-info.ts";
import type {
  RegistryAsset,
  RegistryChain,
} from "../../../scripts/cosmos-chains/registry-chain.ts";

const asset = (
  base: string,
  symbol: string,
  exponent: number
): RegistryAsset => ({
  base,
  symbol,
  display: symbol.toLowerCase(),
  denomUnits: [
    { denom: base, exponent: 0 },
    { denom: symbol.toLowerCase(), exponent },
  ],
});

const chain: RegistryChain = {
  chainName: "evmos",
  chainId: "evmos_9001-2",
  prettyName: "Evmos",
  bech32Prefix: "evmos",
  slip44: 60,
  keyAlgos: ["ethsecp256k1"],
  fees: {
    feeTokens: [
      { denom: "ibc/USDC", averageGasPrice: 0.1 },
      {
        denom: "aevmos",
        lowGasPrice: 20_000_000_000,
        averageGasPrice: 25_000_000_000,
        highGasPrice: 40_000_000_000,
      },
    ],
  },
  staking: { stakingTokens: [{ denom: "aevmos" }] },
  codebase: { sdk: { type: "cosmos", version: "v0.47.5" } },
  apis: {
    rpc: [{ address: "https://rpc.evmos" }],
    rest: [{ address: "https://rest.evmos" }],
  },
};

// The staking token is not the first native asset.
const assets = [asset("ibc/USDC", "USDC", 6), asset("aevmos", "EVMOS", 18)];

const usdc = {
  coinDenom: "USDC",
  coinMinimalDenom: "ibc/USDC",
  coinDecimals: 6,
};
const evmos = {
  coinDenom: "EVMOS",
  coinMinimalDenom: "aevmos",
  coinDecimals: 18,
};
const defaultGasPriceStep = { low: 0.01, average: 0.025, high: 0.04 };

describe("Keplr chain info", () => {
  it("describes a chain from its registry entry and native tokens", () => {
    expect(toKeplrChainInfo(chain, assets)).toEqual({
      chainId: "evmos_9001-2",
      chainName: "Evmos",
      rpc: "https://rpc.evmos",
      rest: "https://rest.evmos",
      bip44: { coinType: 60 },
      bech32Config: {
        bech32PrefixAccAddr: "evmos",
        bech32PrefixAccPub: "evmospub",
        bech32PrefixValAddr: "evmosvaloper",
        bech32PrefixValPub: "evmosvaloperpub",
        bech32PrefixConsAddr: "evmosvalcons",
        bech32PrefixConsPub: "evmosvalconspub",
      },
      currencies: [usdc, evmos],
      stakeCurrency: evmos,
      feeCurrencies: [
        // Prices the registry leaves out take Keplr's defaults.
        { ...usdc, gasPriceStep: { ...defaultGasPriceStep, average: 0.1 } },
        {
          ...evmos,
          gasPriceStep: {
            low: 20_000_000_000,
            average: 25_000_000_000,
            high: 40_000_000_000,
          },
        },
      ],
      features: [
        "stargate",
        "no-legacy-stdTx",
        "ibc-transfer",
        "ibc-go",
        "eth-address-gen",
        "eth-key-sign",
      ],
    });
  });

  it("pays fees in the staking token at default prices when none are listed", () => {
    const { fees: _fees, codebase: _codebase, ...noFees } = chain;

    expect(toKeplrChainInfo(noFees, assets)).toMatchObject({
      feeCurrencies: [{ ...evmos, gasPriceStep: defaultGasPriceStep }],
      // Chains that state no SDK version are taken to be Stargate (0.40).
      features: ["stargate", "ibc-transfer", "eth-address-gen", "eth-key-sign"],
    });
  });

  it("describes no chain a wallet could not add", () => {
    expect(toKeplrChainInfo(chain, [])).toBeUndefined();
    expect(toKeplrChainInfo({ ...chain, apis: {} }, assets)).toBeUndefined();
  });
});
