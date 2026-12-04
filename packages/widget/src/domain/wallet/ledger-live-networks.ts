import type { WalletNetwork } from "./network";

/**
 * Every network the widget supports in Ledger Live: Ledger Live has an
 * account currency for it and the widget converts its transactions. The
 * Ledger connector offers accounts, and Ledger Live entry is allowed, only on
 * these networks. Their Ledger currencies belong to the Ledger adapter.
 */
const ledgerLiveNetworks = [
  "ethereum",
  "polygon",
  "arbitrum",
  "optimism",
  "avalanche-c",
  "ethereum-hoodi",
  "ethereum-sepolia",
  "binance",
  "base",
  "linea",
  "sonic",
  "unichain",
  "hyperevm",
  "core",
  "monad",
  "monad-testnet",
  "robinhood",
  "robinhood-testnet",
  "celo",
  "cosmos",
  "cronos",
  "osmosis",
  "coreum",
  "axelar",
  "stargaze",
  "secret",
  "umee",
  "desmos",
  "onomy",
  "quicksilver",
  "persistence",
  "dydx",
  "injective",
  "sei",
  "mantra",
  "near",
  "tezos",
  "solana",
  "tron",
  "ton",
  "polkadot",
] as const satisfies ReadonlyArray<WalletNetwork>;

export type LedgerLiveNetwork = (typeof ledgerLiveNetworks)[number];

const ledgerLiveNetworkSet: ReadonlySet<string> = new Set(ledgerLiveNetworks);

export const isLedgerLiveNetwork = (
  network: string
): network is LedgerLiveNetwork => ledgerLiveNetworkSet.has(network);
