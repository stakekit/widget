import type { Currency } from "@ledgerhq/wallet-api-client";
import { Record as ERecord } from "effect";

import type { LedgerLiveNetwork } from "../../../../../domain/wallet/ledger-live-networks";
import type { WalletNetwork } from "../../../../../domain/wallet/network";
import {
  ledgerLiveCurrencies,
  type SupportedLedgerLiveFamilies,
} from "./ledger-live-currencies";

export type SupportedLedgerFamiliesWithCurrency = Record<
  SupportedLedgerLiveFamilies,
  Record<
    Currency["id"],
    {
      family: SupportedLedgerLiveFamilies;
      currencyId: Currency["id"];
      network: LedgerLiveNetwork;
    }
  >
>;

const ledgerLiveCurrencyEntries = ERecord.toEntries(ledgerLiveCurrencies);

/**
 * A family's Ledger currencies by currency id; a family with one network
 * takes any account of that family, under `"*"`.
 */
const currenciesOf = (family: SupportedLedgerLiveFamilies) => {
  const currencies = ledgerLiveCurrencyEntries.filter(
    ([, currency]) => currency.family === family
  );
  return Object.fromEntries(
    currencies.map(([network, { currencyId }]) => [
      currencies.length === 1 ? "*" : currencyId,
      { currencyId, family, network },
    ])
  );
};

export const supportedLedgerFamiliesWithCurrency: SupportedLedgerFamiliesWithCurrency =
  {
    near: currenciesOf("near"),
    tezos: currenciesOf("tezos"),
    solana: currenciesOf("solana"),
    tron: currenciesOf("tron"),
    ton: currenciesOf("ton"),
    polkadot: currenciesOf("polkadot"),
    celo: currenciesOf("celo"),
    ethereum: currenciesOf("ethereum"),
    cosmos: currenciesOf("cosmos"),
  };

export const ledgerChainPriority = new Map<WalletNetwork, number>([
  ["polkadot", 1],
  ["avalanche-c", 2],
  ["tron", 3],
  ["binance", 4],
  ["cronos", 5],
  ["polygon", 6],
]);
