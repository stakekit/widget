import type { Currency, Families } from "@ledgerhq/wallet-api-client";

import type { LedgerLiveNetwork } from "../../../../../domain/wallet/ledger-live-networks";

/** The Ledger Live account families the widget signs for. */
export type SupportedLedgerLiveFamilies = Extract<
  Families,
  | "celo"
  | "cosmos"
  | "ethereum"
  | "near"
  | "polkadot"
  | "solana"
  | "tezos"
  | "ton"
  | "tron"
>;

type LedgerLiveCurrency = Readonly<{
  /** The Ledger Live currency id of the network's accounts. */
  currencyId: Currency["id"];
  /** The account family Ledger Live signs the network's transactions as. */
  family: SupportedLedgerLiveFamilies;
}>;

/**
 * Each Ledger Live Network's Ledger Live currency and account family. Ids
 * follow `ledger-live` `domain/entity/currency-crypto/src/currencies`.
 */
export const ledgerLiveCurrencies = {
  ethereum: { currencyId: "ethereum", family: "ethereum" },
  polygon: { currencyId: "polygon", family: "ethereum" },
  arbitrum: { currencyId: "arbitrum", family: "ethereum" },
  optimism: { currencyId: "optimism", family: "ethereum" },
  "avalanche-c": { currencyId: "avalanche_c_chain", family: "ethereum" },
  "ethereum-hoodi": { currencyId: "ethereum_hoodi", family: "ethereum" },
  "ethereum-sepolia": { currencyId: "ethereum_sepolia", family: "ethereum" },
  binance: { currencyId: "bsc", family: "ethereum" },
  base: { currencyId: "base", family: "ethereum" },
  linea: { currencyId: "linea", family: "ethereum" },
  sonic: { currencyId: "sonic", family: "ethereum" },
  unichain: { currencyId: "unichain", family: "ethereum" },
  hyperevm: { currencyId: "hyperevm", family: "ethereum" },
  core: { currencyId: "core", family: "ethereum" },
  monad: { currencyId: "monad", family: "ethereum" },
  "monad-testnet": { currencyId: "monad_testnet", family: "ethereum" },
  robinhood: { currencyId: "robinhood", family: "ethereum" },
  "robinhood-testnet": { currencyId: "robinhood_testnet", family: "ethereum" },
  // Celo is an EVM network, but Ledger Live signs it as its own family.
  celo: { currencyId: "celo", family: "celo" },
  cosmos: { currencyId: "cosmos", family: "cosmos" },
  cronos: { currencyId: "crypto_org", family: "cosmos" },
  osmosis: { currencyId: "osmo", family: "cosmos" },
  coreum: { currencyId: "coreum", family: "cosmos" },
  axelar: { currencyId: "axelar", family: "cosmos" },
  stargaze: { currencyId: "stargaze", family: "cosmos" },
  secret: { currencyId: "secret_network", family: "cosmos" },
  umee: { currencyId: "umee", family: "cosmos" },
  desmos: { currencyId: "desmos", family: "cosmos" },
  onomy: { currencyId: "onomy", family: "cosmos" },
  quicksilver: { currencyId: "quicksilver", family: "cosmos" },
  persistence: { currencyId: "persistence", family: "cosmos" },
  dydx: { currencyId: "dydx", family: "cosmos" },
  injective: { currencyId: "injective", family: "cosmos" },
  sei: { currencyId: "sei", family: "cosmos" },
  mantra: { currencyId: "mantra", family: "cosmos" },
  near: { currencyId: "near", family: "near" },
  tezos: { currencyId: "tezos", family: "tezos" },
  solana: { currencyId: "solana", family: "solana" },
  tron: { currencyId: "tron", family: "tron" },
  ton: { currencyId: "ton", family: "ton" },
  polkadot: { currencyId: "assethub_polkadot", family: "polkadot" },
} as const satisfies Record<LedgerLiveNetwork, LedgerLiveCurrency>;
