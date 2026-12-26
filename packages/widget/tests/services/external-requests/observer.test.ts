import { describe, expect, it } from "vitest";

import { observerOf } from "../../../src/services/external-requests/internal/observer.ts";
import { disconnectedLedgerConnectorState } from "../../../src/services/wallet/wallet-state.ts";
import { decliningHostWallet } from "../../support/host-wallet.ts";
import { connectedWallet } from "../../support/wallet.ts";

const connection = connectedWallet();

/** The host of a wallet connected on Ethereum, reporting `currentChain`. */
const hostReporting = (currentChain: number) => ({
  type: "generic" as const,
  borrow: false as const,
  currentAddress: connection.address,
  currentChain,
  provider: {
    ...decliningHostWallet,
    getTransactionStatus: async () => ({ status: "pending" as const }),
  },
});

describe("observerOf", () => {
  it("follows requests after a switch the host has not reported", () => {
    const switched = {
      connection: {
        ...connection,
        connector: Object.assign(Object.create(connection.connector), {
          hostChainFor: (reported: number) => (reported === 10 ? 1 : reported),
        }),
      },
      ledger: disconnectedLedgerConnectorState,
    };

    expect(observerOf(switched, hostReporting(10))).not.toBeNull();
    expect(observerOf(switched, hostReporting(137))).toBeNull();
  });
});
