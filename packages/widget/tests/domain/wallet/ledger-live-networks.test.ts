import { describe, expect, it } from "vitest";

import { isLedgerLiveNetwork } from "../../../src/domain/wallet/ledger-live-networks";

describe("Ledger Live networks", () => {
  it("supports the EVM networks Ledger Live has a currency for, testnets included", () => {
    expect(
      [
        "base",
        "linea",
        "sonic",
        "unichain",
        "hyperevm",
        "core",
        "monad",
        "robinhood",
        "ethereum-sepolia",
        "monad-testnet",
        "robinhood-testnet",
      ].every(isLedgerLiveNetwork)
    ).toBe(true);
  });

  it("leaves out networks Ledger Live has no currency for", () => {
    expect(
      [
        "gnosis",
        "katana",
        "plasma",
        "harmony",
        "viction",
        "pharos",
        "akash",
      ].some(isLedgerLiveNetwork)
    ).toBe(false);
  });

  it("leaves out Cosmos networks Ledger Live no longer lists", () => {
    expect(
      ["stargaze", "umee", "onomy", "quicksilver", "sei"].some(
        isLedgerLiveNetwork
      )
    ).toBe(false);
  });
});
