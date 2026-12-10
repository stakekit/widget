import { describe, expect, expectTypeOf, it } from "vitest";

import type { BorrowNetwork } from "../../../src/domain/borrow/network.ts";
import type { Network as NetworkContract } from "../../../src/domain/network/contract.ts";
import { intersectNetworkLiterals } from "../../../src/domain/network/intersection.ts";
import type { Network } from "../../../src/domain/network/network.ts";
import type { WalletNetwork } from "../../../src/domain/wallet/network.ts";
import {
  isCosmosWalletNetwork,
  isEvmWalletNetwork,
} from "../../../src/domain/wallet/network.ts";
import type { SKNetwork } from "../../../src/public-api/types.ts";

describe("Network", () => {
  it("contains only network identities declared by both backends", () => {
    expect(
      intersectNetworkLiterals(
        ["ethereum", "legacy-only", "shared"],
        ["yield-only", "shared", "ethereum"]
      )
    ).toEqual(["ethereum", "shared"]);
  });

  it("rejects an empty backend intersection", () => {
    expect(() =>
      intersectNetworkLiterals(["legacy-only"], ["yield-only"])
    ).toThrow("Legacy and Yield Networks have no shared values");
  });

  it("matches the private public transaction Network contract", () => {
    expectTypeOf<Network>().toEqualTypeOf<NetworkContract>();
    expectTypeOf<Network>().toEqualTypeOf<SKNetwork>();
    // The runtime schema and the types-only union hosts compile against
    // must list the same Networks.
    expectTypeOf<
      (typeof Network.literals)[number]
    >().toEqualTypeOf<SKNetwork>();
  });

  it("limits Borrow Networks to Wallet Networks", () => {
    expectTypeOf<BorrowNetwork>().toMatchTypeOf<WalletNetwork>();
  });

  it("classifies wallet ecosystems without admitting non-wallet Networks", () => {
    expect(isEvmWalletNetwork("ethereum")).toBe(true);
    expect(isEvmWalletNetwork("robinhood")).toBe(true);
    expect(isEvmWalletNetwork("robinhood-testnet")).toBe(true);
    expect(isEvmWalletNetwork("plume")).toBe(false);
    expect(isCosmosWalletNetwork("cosmos")).toBe(true);
    expect(isCosmosWalletNetwork("evmos")).toBe(false);
  });
});
