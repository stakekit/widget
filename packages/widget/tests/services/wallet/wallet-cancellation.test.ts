import { describe, expect, it } from "@effect/vitest";

import {
  isWalletRejection,
  someWalletError,
} from "../../../src/services/wallet/wallet-cancellation.ts";

class ProviderError extends Error {
  override readonly name = "ProviderError";
  // Declared on the class, as some SDKs do.
  get statusCode() {
    return 0x69_85;
  }
}

const cyclic: { code: number; cause?: unknown } = { code: -32_000 };
cyclic.cause = { error: cyclic };

describe("wallet errors", () => {
  it.each([
    ["a code beside an unreadable message", { code: 4001, message: {} }],
    ["a code beside an unreadable name", { code: "4001", name: 1 }],
    ["WalletConnect's code", { code: 5000, statusCode: "none" }],
    ["a wrapped error", { code: null, cause: { error: { code: 4001 } } }],
    ["an error beside a null cause", { cause: null, error: { code: 4001 } }],
  ])("recognizes a rejection by %s", (_name, cause) => {
    expect(isWalletRejection(cause)).toBe(true);
  });

  it.each([
    ["nothing", undefined],
    ["null", null],
    ["a number", 4001],
    ["a list", [4001]],
    ["another code", { code: 4100 }],
    ["errors that wrap each other", cyclic],
  ])("reads %s as no rejection", (_name, cause) => {
    expect(isWalletRejection(cause)).toBe(false);
  });

  it("gives matchers each field only as its own type", () => {
    const seen: Array<unknown> = [];
    const collect = (cause: unknown) =>
      someWalletError(cause, (error) => {
        seen.push(error);
        return false;
      });
    collect({ code: {}, message: 1, name: "WalletError", statusCode: "x" });
    collect("Confirmation declined by user");
    collect(new ProviderError("locked"));

    expect(seen).toMatchObject([
      { code: undefined, message: undefined, name: "WalletError" },
      { message: "Confirmation declined by user" },
      { message: "locked", name: "ProviderError", statusCode: 0x69_85 },
    ]);
    expect(seen[0]).toHaveProperty("statusCode", undefined);
  });
});
