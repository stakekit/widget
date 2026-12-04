import { describe, expect, it } from "vitest";

import { isLedgerLiveEnterable } from "../../../src/domain/earn/ledger-live";
import { yieldApiYieldDtoFixture, yieldApiYieldFixture } from "../../fixtures";

const wire = yieldApiYieldDtoFixture();

const yieldOn = (
  network: string,
  {
    supportsLedgerWalletApi = true,
  }: { readonly supportsLedgerWalletApi?: boolean } = {}
) => {
  const token = { ...wire.token, network } as typeof wire.token;
  return yieldApiYieldFixture({
    mechanics: {
      ...wire.mechanics,
      gasFeeToken: token,
      supportsLedgerWalletApi,
    },
    token,
  });
};

describe("Ledger Live entry allow-list", () => {
  it("refuses a yield the Yield API does not mark as Ledger Live supported", () => {
    expect(
      isLedgerLiveEnterable(
        yieldOn("ethereum", { supportsLedgerWalletApi: false })
      )
    ).toBe(false);
  });

  it("enters supported yields on mapped EVM networks and Celo", () => {
    expect(isLedgerLiveEnterable(yieldOn("ethereum"))).toBe(true);
    expect(isLedgerLiveEnterable(yieldOn("base"))).toBe(true);
    expect(isLedgerLiveEnterable(yieldOn("celo"))).toBe(true);
  });

  it("refuses EVM networks without a Ledger currency", () => {
    expect(isLedgerLiveEnterable(yieldOn("gnosis"))).toBe(false);
  });

  it("enters supported yields on Ledger Live Cosmos networks and Tezos", () => {
    expect(isLedgerLiveEnterable(yieldOn("cosmos"))).toBe(true);
    expect(isLedgerLiveEnterable(yieldOn("osmosis"))).toBe(true);
    expect(isLedgerLiveEnterable(yieldOn("tezos"))).toBe(true);
  });

  it("refuses Cosmos networks without a Ledger currency", () => {
    for (const network of [
      "akash",
      "stargaze",
      "umee",
      "onomy",
      "quicksilver",
      "sei",
    ]) {
      expect(isLedgerLiveEnterable(yieldOn(network))).toBe(false);
    }
  });
});
