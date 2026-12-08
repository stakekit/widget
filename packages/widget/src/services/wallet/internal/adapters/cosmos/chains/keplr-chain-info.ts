export type KeplrCurrency = Readonly<{
  coinDenom: string;
  coinMinimalDenom: string;
  coinDecimals: number;
  coinGeckoId?: string;
  coinImageUrl?: string;
}>;

export type KeplrFeeCurrency = KeplrCurrency &
  Readonly<{
    gasPriceStep: Readonly<{ low: number; average: number; high: number }>;
  }>;

/**
 * The chain description Keplr-compatible wallets take in
 * `experimentalSuggestChain`, for chains they do not ship with.
 */
export type KeplrChainInfo = Readonly<{
  chainId: string;
  chainName: string;
  rpc: string;
  rest: string;
  bip44: Readonly<{ coinType: number }>;
  bech32Config: Readonly<{
    bech32PrefixAccAddr: string;
    bech32PrefixAccPub: string;
    bech32PrefixValAddr: string;
    bech32PrefixValPub: string;
    bech32PrefixConsAddr: string;
    bech32PrefixConsPub: string;
  }>;
  currencies: ReadonlyArray<KeplrCurrency>;
  stakeCurrency: KeplrCurrency;
  feeCurrencies: ReadonlyArray<KeplrFeeCurrency>;
  features: ReadonlyArray<string>;
}>;
