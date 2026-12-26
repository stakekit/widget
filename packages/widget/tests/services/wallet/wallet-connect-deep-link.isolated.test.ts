/** The wallet app of a WalletConnect session on the page after a reload. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MemoryStorage } from "../../../src/services/persistence/page-storage.ts";

const key = "WALLETCONNECT_DEEPLINK_CHOICE";

/** The module as a newly loaded page has it: only the storage is kept. */
const loadPage = async () => {
  vi.resetModules();
  const { walletAppChoice } =
    await import("../../../src/services/wallet/internal/platform/wallet-connect-deep-link.ts");
  return walletAppChoice;
};

beforeEach(async () => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  const choice = await loadPage();
  for (const session of ["tron", "solana"]) {
    localStorage.setItem(key, `${session}-app`);
    choice.keep(session);
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("goes with its session after a reload", async () => {
  const choice = await loadPage();

  choice.forget("solana");

  expect(localStorage.getItem(key)).toBeNull();
});

it("stays after a reload when another session ends", async () => {
  const choice = await loadPage();

  choice.forget("tron");

  expect(localStorage.getItem(key)).toBe("solana-app");
});
