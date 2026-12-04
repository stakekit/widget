import { Record } from "effect";
import { describe, expect, it } from "vitest";

import { isEvmWalletNetwork } from "../../../src/domain/wallet/network";
import { ledgerLiveCurrencies } from "../../../src/services/wallet/internal/adapters/ledger/ledger-live-currencies";

const entries = Record.toEntries(ledgerLiveCurrencies);

describe("Ledger Live currencies", () => {
  it("maps each network to its own Ledger Live currency", () => {
    const currencyIds = entries.map(([, { currencyId }]) => currencyId);

    expect(new Set(currencyIds).size).toBe(currencyIds.length);
  });

  it("signs EVM accounts only on EVM wallet networks", () => {
    expect(
      entries
        .filter(([, { family }]) => family === "ethereum")
        .every(([network]) => isEvmWalletNetwork(network))
    ).toBe(true);
  });

  it("maps the EVM testnets to Ledger Live's testnet currencies", () => {
    expect(ledgerLiveCurrencies["ethereum-sepolia"].currencyId).toBe(
      "ethereum_sepolia"
    );
    expect(ledgerLiveCurrencies["monad-testnet"].currencyId).toBe(
      "monad_testnet"
    );
    expect(ledgerLiveCurrencies["robinhood-testnet"].currencyId).toBe(
      "robinhood_testnet"
    );
  });
});
