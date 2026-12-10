import { Schema } from "effect";

const Endpoints = Schema.Array(Schema.Struct({ address: Schema.String }));
const LogoUrls = Schema.Struct({
  png: Schema.optionalKey(Schema.String),
  svg: Schema.optionalKey(Schema.String),
});

/**
 * The chain-registry fields the wallet chains and Keplr descriptions read.
 * `pnpm gen:cosmos-chains` and the staleness test decode each supported chain
 * with it and fail on a chain the registry describes wrongly.
 */
const RegistryChainSchema = Schema.Struct({
  chainId: Schema.String,
  chainName: Schema.String,
  prettyName: Schema.optionalKey(Schema.String),
  bech32Prefix: Schema.optionalKey(Schema.String),
  slip44: Schema.optionalKey(Schema.Finite),
  keyAlgos: Schema.optionalKey(Schema.Array(Schema.String)),
  fees: Schema.optionalKey(
    Schema.Struct({
      feeTokens: Schema.Array(
        Schema.Struct({
          denom: Schema.String,
          lowGasPrice: Schema.optionalKey(Schema.Finite),
          averageGasPrice: Schema.optionalKey(Schema.Finite),
          highGasPrice: Schema.optionalKey(Schema.Finite),
        })
      ),
    })
  ),
  staking: Schema.optionalKey(
    Schema.Struct({
      stakingTokens: Schema.Array(Schema.Struct({ denom: Schema.String })),
    })
  ),
  codebase: Schema.optionalKey(
    Schema.Struct({
      sdk: Schema.optionalKey(
        Schema.Struct({
          type: Schema.String,
          version: Schema.optionalKey(Schema.String),
        })
      ),
      cosmwasm: Schema.optionalKey(
        Schema.Struct({
          enabled: Schema.optionalKey(Schema.Boolean),
          version: Schema.optionalKey(Schema.String),
        })
      ),
    })
  ),
  apis: Schema.optionalKey(
    Schema.Struct({
      rpc: Schema.optionalKey(Endpoints),
      rest: Schema.optionalKey(Endpoints),
    })
  ),
  logoURIs: Schema.optionalKey(LogoUrls),
});
export type RegistryChain = typeof RegistryChainSchema.Type;

/** The asset fields a Keplr currency reads. */
const RegistryAssetSchema = Schema.Struct({
  base: Schema.String,
  symbol: Schema.String,
  display: Schema.String,
  denomUnits: Schema.Array(
    Schema.Struct({ denom: Schema.String, exponent: Schema.Finite })
  ),
  coingeckoId: Schema.optionalKey(Schema.String),
  logoURIs: Schema.optionalKey(LogoUrls),
});
export type RegistryAsset = typeof RegistryAssetSchema.Type;

export const decodeRegistryChain =
  Schema.decodeUnknownSync(RegistryChainSchema);

const decodeRegistryAsset = Schema.decodeUnknownSync(RegistryAssetSchema);

const isAssetList = Schema.is(
  Schema.Struct({ assets: Schema.Array(Schema.Unknown) })
);
const isAssetWithBase = Schema.is(Schema.Struct({ base: Schema.String }));

/**
 * The chain's staking tokens and the fee tokens the registry prices, from its
 * asset list. Other assets are left unread, so a malformed IBC asset cannot
 * fail the generator.
 */
export const nativeAssets = (
  chain: RegistryChain,
  assetList: unknown
): ReadonlyArray<RegistryAsset> => {
  const denoms = new Set([
    ...(chain.staking?.stakingTokens ?? []).map((token) => token.denom),
    ...(chain.fees?.feeTokens ?? [])
      .filter(
        (token) =>
          token.lowGasPrice !== undefined ||
          token.averageGasPrice !== undefined ||
          token.highGasPrice !== undefined
      )
      .map((token) => token.denom),
  ]);
  const assets = isAssetList(assetList) ? assetList.assets : [];
  return assets.flatMap((asset) =>
    isAssetWithBase(asset) && denoms.has(asset.base)
      ? [decodeRegistryAsset(asset)]
      : []
  );
};
