import type {
  KeplrChainInfo,
  KeplrCurrency,
  KeplrFeeCurrency,
} from "../../src/services/wallet/internal/adapters/cosmos/chains/keplr-chain-info.ts";
import type { RegistryAsset, RegistryChain } from "./registry-chain.ts";

type MajorMinor = readonly [major: number, minor: number];

/** `[major, minor]` of the first `x.y` in a registry version string. */
const majorMinor = (version: string | undefined): MajorMinor | undefined => {
  const match = version?.match(/(\d+)\.(\d+)/);
  return match ? [Number(match[1]), Number(match[2])] : undefined;
};

const atLeast = (
  [major, minor]: MajorMinor,
  [minMajor, minMinor]: MajorMinor
) => major > minMajor || (major === minMajor && minor >= minMinor);

/** Keplr's feature flags, read from the chain's Cosmos SDK and CosmWasm versions. */
const features = (chain: RegistryChain) => {
  const codebase = chain.codebase;
  // Chains that do not state their SDK version are taken to be Stargate (0.40).
  const sdk: MajorMinor = majorMinor(
    codebase?.sdk?.type === "cosmos" ? codebase.sdk.version : undefined
  ) ?? [0, 40];
  const cosmwasmEnabled = codebase?.cosmwasm?.enabled ?? false;
  const cosmwasm: MajorMinor = majorMinor(codebase?.cosmwasm?.version) ?? [
    0, 24,
  ];
  const ethereumKeys = chain.keyAlgos?.includes("ethsecp256k1") ?? false;

  return [
    "stargate",
    ...(atLeast(sdk, [0, 43]) ? ["no-legacy-stdTx"] : []),
    "ibc-transfer",
    ...(atLeast(sdk, [0, 45]) ? ["ibc-go"] : []),
    ...(cosmwasmEnabled ? ["cosmwasm"] : []),
    ...(cosmwasmEnabled && atLeast(cosmwasm, [0, 24]) ? ["wasmd_0.24+"] : []),
    ...(ethereumKeys ? ["eth-address-gen", "eth-key-sign"] : []),
  ];
};

const toCurrency = (asset: RegistryAsset): KeplrCurrency | undefined => {
  const coinDecimals = asset.denomUnits.find(
    (unit) => unit.denom === asset.display
  )?.exponent;
  if (coinDecimals === undefined) return undefined;
  const coinImageUrl = asset.logoURIs?.svg ?? asset.logoURIs?.png;
  return {
    coinDenom: asset.symbol,
    coinMinimalDenom: asset.base,
    coinDecimals,
    ...(asset.coingeckoId ? { coinGeckoId: asset.coingeckoId } : {}),
    ...(coinImageUrl === undefined ? {} : { coinImageUrl }),
  };
};

/**
 * The chain's Keplr description with its native currencies, the staking and
 * fee tokens in `assets`. `undefined` when the registry lacks what a wallet
 * needs.
 */
export const toKeplrChainInfo = (
  chain: RegistryChain,
  assets: ReadonlyArray<RegistryAsset>
): KeplrChainInfo | undefined => {
  const rpc = chain.apis?.rpc?.[0]?.address;
  const rest = chain.apis?.rest?.[0]?.address;
  const prefix = chain.bech32Prefix;
  if (!rpc || !rest || !prefix || chain.slip44 === undefined) {
    return undefined;
  }

  const feeTokens = chain.fees?.feeTokens ?? [];
  const stakingDenoms = new Set(
    chain.staking?.stakingTokens.map((token) => token.denom)
  );
  const currencies = assets.flatMap((asset) => {
    const currency = toCurrency(asset);
    return currency ? [currency] : [];
  });
  const stakeCurrency =
    currencies.find((currency) =>
      stakingDenoms.has(currency.coinMinimalDenom)
    ) ?? currencies[0];
  if (!stakeCurrency) return undefined;

  const withGasPriceStep = (currency: KeplrCurrency): KeplrFeeCurrency => {
    const token = feeTokens.find(
      (feeToken) => feeToken.denom === currency.coinMinimalDenom
    );
    return {
      ...currency,
      gasPriceStep: {
        low: token?.lowGasPrice ?? 0.01,
        average: token?.averageGasPrice ?? 0.025,
        high: token?.highGasPrice ?? 0.04,
      },
    };
  };
  const feeCurrencies = currencies
    .filter((currency) =>
      feeTokens.some((token) => token.denom === currency.coinMinimalDenom)
    )
    .map(withGasPriceStep);

  return {
    chainId: chain.chainId,
    chainName: chain.prettyName ?? chain.chainName,
    rpc,
    rest,
    bip44: { coinType: chain.slip44 },
    bech32Config: {
      bech32PrefixAccAddr: prefix,
      bech32PrefixAccPub: `${prefix}pub`,
      bech32PrefixValAddr: `${prefix}valoper`,
      bech32PrefixValPub: `${prefix}valoperpub`,
      bech32PrefixConsAddr: `${prefix}valcons`,
      bech32PrefixConsPub: `${prefix}valconspub`,
    },
    currencies,
    stakeCurrency,
    feeCurrencies: feeCurrencies.length
      ? feeCurrencies
      : [withGasPriceStep(stakeCurrency)],
    features: features(chain),
  };
};
