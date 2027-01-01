import { describe, expect, it } from "vitest";

import { projectYieldEntry } from "../../../../src/features/yield-entry/index.ts";
import { genericHost } from "../../../support/host-wallet.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { entryInput, nativeYield } from "./entry-fixture.ts";

const eligible = entryInput({ amount: "1" });
const blocked = { blocking: true, loading: false };

describe("Yield Entry submission", () => {
  it.each([
    {
      expected: "Unavailable",
      input: {
        ...eligible,
        wallet: walletShare(),
        configuration: { hideGasFee: false, externalProviders: genericHost() },
      },
      name: "external provider owns connection",
    },
    {
      expected: "Unavailable",
      input: {
        ...eligible,
        wallet: walletShare({ ...connectedWallet(), status: "connecting" }),
      },
      name: "wallet connection in progress with a retained scope",
    },
    {
      expected: "AddLedgerAccount",
      input: {
        ...eligible,
        wallet: walletShare({
          ...connectedWallet(),
          isLedgerLiveAccountPlaceholder: true,
        }),
      },
      name: "connected Ledger placeholder",
    },
    {
      expected: "ConnectWallet",
      input: { ...eligible, wallet: walletShare() },
      name: "disconnected wallet",
    },
    {
      expected: "ConnectWallet",
      input: {
        ...eligible,
        wallet: walletShare({
          ...connectedWallet(),
          network: null,
          status: "unsupported",
          ledgerAccounts: null,
          additionalAddresses: null,
          isLedgerLiveAccountPlaceholder: false,
        }),
      },
      name: "wallet with an address but no supported scope",
    },
    {
      expected: "Invalid",
      input: entryInput({ amount: "3" }),
      name: "invalid amount",
    },
    {
      expected: "Unavailable",
      input: { ...eligible, yield: null },
      name: "missing yield",
    },
    {
      expected: "KycBlocked",
      input: { ...eligible, kyc: blocked },
      name: "KYC block",
    },
    {
      expected: "Unavailable",
      input: { ...eligible, readiness: "Refreshing" },
      name: "refreshing balance",
    },
    { expected: "StartYieldFlow", input: eligible, name: "eligible entry" },
  ] as const)("resolves $name", ({ expected, input }) => {
    expect(projectYieldEntry(input).form.submission._tag).toBe(expected);
  });

  it("keeps validation ahead of preparation and KYC rejection", () => {
    expect(
      projectYieldEntry({
        ...entryInput({ amount: "3" }),
        kyc: blocked,
        yield: { ...nativeYield, status: { enter: false, exit: true } },
      }).form.submission
    ).toEqual({ _tag: "Invalid" });
  });

  it("never estimates or opens Review for the previous network's selection", () => {
    const entry = projectYieldEntry({
      ...eligible,
      wallet: walletShare({ ...connectedWallet(), network: "base" }),
    });
    expect(entry.simulations).toEqual({ fee: null, reserve: null });
    expect(entry.form.cta).toMatchObject({
      _tag: "Submit",
      disabled: true,
      loading: false,
    });
    expect(entry.form.submission._tag).toBe("WrongNetwork");
  });
});
