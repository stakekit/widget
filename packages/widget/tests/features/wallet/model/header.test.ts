import { describe, expect, it } from "vitest";

import { headerWalletControls } from "../../../../src/features/wallet/model/header.ts";
import { disconnectedNormalizedWalletState } from "../../../../src/services/wallet/wallet-state.ts";
import {
  connectedWallet,
  mockConnector,
  unsupportedWallet,
  walletShare,
} from "../../../support/wallet.ts";

const configuration = {
  hideChainSelector: false,
  hideAccountAndChainSelector: false,
  hostProfile: { hidesHeaderWalletControl: false },
};

const connected = walletShare(connectedWallet());

describe("headerWalletControls", () => {
  it("shows the pills and the disconnect button for a connected wallet", () => {
    expect(
      headerWalletControls({
        placement: "row",
        wallet: connected,
        configuration,
      })
    ).toEqual({ network: true, account: true, disconnect: true });
  });

  it("shows nothing before the wallets start or without a wallet", () => {
    const none = { network: false, account: false, disconnect: false };
    expect(
      headerWalletControls({
        placement: "row",
        wallet: { ...connected, ready: false },
        configuration,
      })
    ).toEqual(none);
    expect(
      headerWalletControls({
        placement: "tabs",
        wallet: walletShare(),
        configuration,
      })
    ).toEqual(none);
  });

  it("shows the controls for a wallet on an unsupported network", () => {
    expect(
      headerWalletControls({
        placement: "tabs",
        wallet: walletShare(unsupportedWallet()),
        configuration,
      })
    ).toEqual({ network: true, account: true, disconnect: true });
  });

  it.each([
    ["the host's", "externalProviderConnector"],
    ["Ledger Live's", "ledgerLive"],
    ["Safe's", "safe"],
  ])("offers %s wallet no disconnect on an unsupported network", (_, id) => {
    expect(
      headerWalletControls({
        placement: "row",
        wallet: walletShare(
          unsupportedWallet({ connector: { ...mockConnector, id } })
        ),
        configuration,
      })
    ).toEqual({ network: true, account: true, disconnect: false });
  });

  it("shows no account for Ledger Live's placeholder", () => {
    expect(
      headerWalletControls({
        placement: "row",
        wallet: walletShare({
          ...connectedWallet({ address: "N/A" }),
          isLedgerLive: true,
          isLedgerLiveAccountPlaceholder: true,
        }),
        configuration,
      })
    ).toMatchObject({ network: true, account: false });
  });

  it("shows nothing for a wallet still connecting without a network", () => {
    expect(
      headerWalletControls({
        placement: "row",
        wallet: walletShare({
          ...disconnectedNormalizedWalletState,
          status: "connecting",
        }),
        configuration,
      })
    ).toEqual({ network: false, account: false, disconnect: false });
  });

  it("keeps the disconnect button in a row whose Host Profile hides the pills", () => {
    expect(
      headerWalletControls({
        placement: "row",
        wallet: connected,
        configuration: {
          ...configuration,
          hostProfile: { hidesHeaderWalletControl: true },
        },
      })
    ).toEqual({ network: false, account: false, disconnect: true });
  });

  it("leaves the tabs' controls out with hideAccountAndChainSelector", () => {
    const hidden = { ...configuration, hideAccountAndChainSelector: true };
    expect(
      headerWalletControls({
        placement: "tabs",
        wallet: connected,
        configuration: hidden,
      })
    ).toEqual({ network: false, account: false, disconnect: false });
    // A header row of its own ignores it, as today.
    expect(
      headerWalletControls({
        placement: "row",
        wallet: connected,
        configuration: hidden,
      }).account
    ).toBe(true);
  });

  it("drops the network pill with hideChainSelector", () => {
    expect(
      headerWalletControls({
        placement: "tabs",
        wallet: connected,
        configuration: { ...configuration, hideChainSelector: true },
      })
    ).toEqual({ network: false, account: true, disconnect: true });
  });
});
