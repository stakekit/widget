import { describe, expect, it } from "@effect/vitest";
import type { RawTezosTransaction } from "@ledgerhq/wallet-api-core";
import { Result } from "effect";

import { convertTezosLedgerTransaction } from "../../../src/services/wallet/internal/adapters/ledger/tezos-ledger-transaction";

// Forged by the Tezos node (`helpers/forge/operations`, protocol 026) from the
// operations `tezos-native-staking` builds with Taquito 19.2.1: source
// tz1eGb6uLp6ftJe3RhpLkYLkxpw2abHXNyTC (edpkthKSgqEffKMjuAqPfuAEJinqwC16RQMjyyqttLkFDQaShXBLak),
// baker tz1YZXYDGB9fXc339tqzJeUDEuohMeTMgADZ,
// other account tz1Z7udhZWUqEjw4Y9knhvXSVpT91VZazYgF.
const forged = {
  delegate:
    "bed858a14476f28c4763149b378f7ca613ee90b5ad32b6d28cf993360d32346e6e00cc5c4b157a0a93b12eb61c1b8430a81bce94de4d9703c1c407cc0800ff008dbfa29a68a51188816c0bf1df4185ca9ef3dacf",
  revealDelegate:
    "bed858a14476f28c4763149b378f7ca613ee90b5ad32b6d28cf993360d32346e6b00cc5c4b157a0a93b12eb61c1b8430a81bce94de4df602c1c407e80700000707070707070707070707070707070707070707070707070707070707070707006e00cc5c4b157a0a93b12eb61c1b8430a81bce94de4d9703c2c407cc0800ff008dbfa29a68a51188816c0bf1df4185ca9ef3dacf",
  undelegate:
    "bed858a14476f28c4763149b378f7ca613ee90b5ad32b6d28cf993360d32346e6e00cc5c4b157a0a93b12eb61c1b8430a81bce94de4d9703c1c407cc080000",
  transfer:
    "bed858a14476f28c4763149b378f7ca613ee90b5ad32b6d28cf993360d32346e6c00cc5c4b157a0a93b12eb61c1b8430a81bce94de4df403c1c407d00f00c0843d00008dbfa29a68a51188816c0bf1df4185ca9ef3dacf00",
  twoDelegations:
    "bed858a14476f28c4763149b378f7ca613ee90b5ad32b6d28cf993360d32346e6e00cc5c4b157a0a93b12eb61c1b8430a81bce94de4d9703c1c407cc0800ff008dbfa29a68a51188816c0bf1df4185ca9ef3dacf6e00cc5c4b157a0a93b12eb61c1b8430a81bce94de4d9703c2c407cc0800ff0093df63bd290009dd1c12d9fdc3df794ac306a486",
  sourceMismatch:
    "bed858a14476f28c4763149b378f7ca613ee90b5ad32b6d28cf993360d32346e6b00cc5c4b157a0a93b12eb61c1b8430a81bce94de4df602c1c407e80700000707070707070707070707070707070707070707070707070707070707070707006e0093df63bd290009dd1c12d9fdc3df794ac306a4869703c2c407cc0800ff008dbfa29a68a51188816c0bf1df4185ca9ef3dacf",
  revealOnly:
    "bed858a14476f28c4763149b378f7ca613ee90b5ad32b6d28cf993360d32346e6b00cc5c4b157a0a93b12eb61c1b8430a81bce94de4df602c1c407e8070000070707070707070707070707070707070707070707070707070707070707070700",
} as const;

const convert = (unsignedTransaction: string) =>
  convertTezosLedgerTransaction({ network: "tezos", unsignedTransaction });

const delegateToBaker: RawTezosTransaction = {
  family: "tezos",
  mode: "delegate",
  amount: "0",
  recipient: "tz1YZXYDGB9fXc339tqzJeUDEuohMeTMgADZ",
  fees: "407",
  gasLimit: "1100",
};

describe("convertTezosLedgerTransaction", () => {
  it("maps a revealed account's delegation to a delegate transaction", () => {
    expect(convert(forged.delegate)).toEqual(Result.succeed(delegateToBaker));
  });

  it("drops the reveal from a reveal and delegation group, since Ledger Live prepends its own", () => {
    expect(convert(forged.revealDelegate)).toEqual(
      Result.succeed(delegateToBaker)
    );
  });

  it("maps a delegation without a delegate to an undelegate transaction", () => {
    expect(convert(forged.undelegate)).toEqual(
      Result.succeed({
        family: "tezos",
        mode: "undelegate",
        amount: "0",
        recipient: "",
        fees: "407",
        gasLimit: "1100",
      } satisfies RawTezosTransaction)
    );
  });

  // `forged.delegate` with its fee zarith (`9703`, 407) and, in the second
  // case, its gas limit zarith (`cc08`, 1100) replaced by zarith 0 (`00`).
  it("omits a zero fee so Ledger Live estimates it", () => {
    expect(
      convert(forged.delegate.replace("9703c1c407cc08", "00c1c407cc08"))
    ).toEqual(
      Result.succeed({
        family: "tezos",
        mode: "delegate",
        amount: "0",
        recipient: "tz1YZXYDGB9fXc339tqzJeUDEuohMeTMgADZ",
        gasLimit: "1100",
      } satisfies RawTezosTransaction)
    );
  });

  it("omits a zero fee and a zero gas limit", () => {
    expect(
      convert(forged.delegate.replace("9703c1c407cc08", "00c1c40700"))
    ).toEqual(
      Result.succeed({
        family: "tezos",
        mode: "delegate",
        amount: "0",
        recipient: "tz1YZXYDGB9fXc339tqzJeUDEuohMeTMgADZ",
      } satisfies RawTezosTransaction)
    );
  });

  it("decodes the largest tez fee, int64 max mutez, as a 9-byte Zarith", () => {
    expect(
      convert(
        forged.delegate.replace("9703c1c407", `${"ff".repeat(8)}7fc1c407`)
      )
    ).toEqual(
      Result.succeed({
        ...delegateToBaker,
        fees: "9223372036854775807",
      } satisfies RawTezosTransaction)
    );
  });

  it("refuses an overlong Zarith fee instead of overflowing the stack", () => {
    expect(
      convert(
        forged.delegate.replace("9703c1c407", `${"ff".repeat(100_000)}01c1c407`)
      )
    ).toEqual(Result.fail("Invalid Tezos operation: Zarith number too long"));
  });

  it.each([
    ["a transaction operation", forged.transfer],
    ["two delegations", forged.twoDelegations],
    ["a reveal and a delegation from different sources", forged.sourceMismatch],
    ["a reveal without a delegation", forged.revealOnly],
    ["an unknown operation tag", `${forged.delegate.slice(0, 64)}ff00`],
    ["a truncated delegation", forged.delegate.slice(0, -2)],
    ["trailing bytes after the operations", `${forged.delegate}00`],
    ["bytes that are not hex", "not a forged operation"],
    ["odd-length hex", forged.delegate.slice(1)],
    ["garbage bytes", "deadbeef"],
    ["a Ledger Live JSON transaction", JSON.stringify(delegateToBaker)],
  ])("refuses %s", (_, unsignedTransaction) => {
    expect(Result.isFailure(convert(unsignedTransaction))).toBe(true);
  });
});
