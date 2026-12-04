import { describe, expect, it } from "vitest";

import { isSupportedLedgerLiveVersion } from "../../../src/domain/wallet/ledger-live-version";

describe("Ledger Live minimum version", () => {
  it("blocks versions before 4.24.0", () => {
    expect(isSupportedLedgerLiveVersion("4.23.1")).toBe(false);
    expect(isSupportedLedgerLiveVersion("3.99.0")).toBe(false);
  });

  it("allows 4.24.0 and later", () => {
    expect(isSupportedLedgerLiveVersion("4.24.0")).toBe(true);
    expect(isSupportedLedgerLiveVersion("4.31.0")).toBe(true);
    expect(isSupportedLedgerLiveVersion("5.0.0")).toBe(true);
  });

  it("blocks a prerelease of 4.24.0, which comes before it", () => {
    expect(isSupportedLedgerLiveVersion("4.24.0-rc.1")).toBe(false);
  });

  it("allows a prerelease of a later version", () => {
    expect(isSupportedLedgerLiveVersion("4.24.1-rc.1")).toBe(true);
  });

  it("ignores build metadata", () => {
    expect(isSupportedLedgerLiveVersion("4.24.0+abc")).toBe(true);
    expect(isSupportedLedgerLiveVersion("4.23.9+abc")).toBe(false);
  });

  it("blocks a version it cannot parse", () => {
    expect(isSupportedLedgerLiveVersion("")).toBe(false);
    expect(isSupportedLedgerLiveVersion("latest")).toBe(false);
    expect(isSupportedLedgerLiveVersion("4.24")).toBe(false);
  });
});
