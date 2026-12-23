import type { Account } from "@ledgerhq/wallet-api-client";
import { avalanche, mainnet, optimism } from "viem/chains";
import { describe, expect, it } from "vitest";

import { walletChoices } from "../../../src/services/wallet/wallet-choices.ts";
import {
  disconnectedLedgerConnectorState,
  disconnectedNormalizedWalletState,
  type NormalizedWalletState,
} from "../../../src/services/wallet/wallet-state.ts";
import {
  connectedWallet,
  mockConnector,
  rawConnector,
} from "../../support/wallet.ts";

const choices = (connection: NormalizedWalletState) =>
  walletChoices({ connection, ledger: disconnectedLedgerConnectorState });

describe("Wallet choices", () => {
  it("keeps the host's connector order while the picker lists networks needing accounts last", () => {
    const wallet = walletChoices({
      connection: connectedWallet({
        connectorChains: [mainnet, optimism, avalanche],
      }),
      ledger: {
        ...disconnectedLedgerConnectorState,
        disabledChains: [optimism],
      },
    });
    expect(wallet.host).toEqual({
      selectedChainId: mainnet.id,
      chainIds: [mainnet.id, optimism.id, avalanche.id],
    });
    expect(wallet.chains).toEqual([mainnet, avalanche, optimism]);
    expect(wallet.accountRequired).toEqual(new Set([optimism.id]));
  });

  it("gives the host no switch without a connected, switchable wallet", () => {
    const { switchChain: _cannotSwitch, ...connector } = mockConnector;
    expect(choices(disconnectedNormalizedWalletState).host).toBeNull();
    expect(choices({ ...connectedWallet(), connector }).host).toBeNull();
    const unsupported = choices({
      ...disconnectedNormalizedWalletState,
      status: "unsupported",
      connector: mockConnector,
      connectorChains: [avalanche],
    });
    expect(unsupported.host).toBeNull();
    expect(unsupported.chains).toEqual([avalanche]);
  });

  it("tells a raw host no chain state, and still offers its networks", () => {
    const raw = choices({
      ...connectedWallet({ connectorChains: [mainnet, optimism] }),
      connector: rawConnector,
    });
    expect(raw.host).toBeNull();
    expect(raw.chains).toEqual([mainnet, optimism]);
  });

  it("preserves full colliding Ledger addresses as account identities", () => {
    const first = { address: "cosmAaaa1234", id: "first" } as Account;
    const second = { address: "cosmBbbb1234", id: "second" } as Account;
    expect(
      choices({
        ...connectedWallet({ address: "current" }),
        network: "cosmos",
        ledgerAccounts: [first, second],
      }).otherAccounts
    ).toEqual([first.address, second.address]);
  });

  it("excludes the current address case-insensitively only on EVM networks", () => {
    const account = { address: "0xAbCd1234", id: "evm" } as Account;
    const wallet = {
      ...connectedWallet({ address: "0xabcd1234" }),
      ledgerAccounts: [account],
    };
    expect(choices(wallet).otherAccounts).toEqual([]);
    expect(choices({ ...wallet, network: "cosmos" }).otherAccounts).toEqual([
      account.address,
    ]);
  });
});
