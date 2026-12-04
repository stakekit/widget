import { describe, expect, it } from "@effect/vitest";
import type { RawCeloTransaction } from "@ledgerhq/wallet-api-core";
import { Result } from "effect";

import type { Network } from "../../../src/domain/network/network";
import { convertCeloLedgerTransaction } from "../../../src/services/wallet/internal/adapters/ledger/celo-ledger-transaction";

// Built by `celo-celo-native-staking`'s flag-off construction code (its ABIs,
// `ethers` populateTransaction, `cleanEvmTransaction`, `bigIntReplacer`) with
// fixed gas: every call it emits (CREATE_ACCOUNT, LOCK, VOTE, REVOKE, UNLOCK,
// WITHDRAW), plus LockedGold.relock and a CELO transfer, which it never emits
// and Ledger Live has no mode for.
const payload = {
  register:
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x03d090","to":"0x7d21685C17607338b313a7174bAb6620baD0aaB7","data":"0x9dca362f","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
  lock: '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0186a0","value":"0x4563918244f40000","to":"0x6cC083Aed9e3ebe302A6336dBC7c921C9f03349E","data":"0xf83d08ba","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
  vote: '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0493e0","to":"0x8D6677192144292870907E3Fa8A5527fE55A7ff6","data":"0x580d747a00000000000000000000000081cef0668e15639d0b101bdc3067699309d73bed0000000000000000000000000000000000000000000000004563918244f400000000000000000000000000000861a61bf679a30680510ecc238ee43b82c5e843000000000000000000000000e141a5d7a8cfc4ec1b1dc5c2e56eeb3e0e4b6e7f","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
  revoke:
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0493e0","to":"0x8D6677192144292870907E3Fa8A5527fE55A7ff6","data":"0x6e19847500000000000000000000000081cef0668e15639d0b101bdc3067699309d73bed0000000000000000000000000000000000000000000000004563918244f400000000000000000000000000000861a61bf679a30680510ecc238ee43b82c5e843000000000000000000000000e141a5d7a8cfc4ec1b1dc5c2e56eeb3e0e4b6e7f0000000000000000000000000000000000000000000000000000000000000001","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
  unlock:
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0dbba0","to":"0x6cC083Aed9e3ebe302A6336dBC7c921C9f03349E","data":"0x6198e3390000000000000000000000000000000000000000000000004563918244f40000","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
  withdraw:
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0493e0","to":"0x6cC083Aed9e3ebe302A6336dBC7c921C9f03349E","data":"0x2e1a7d4d0000000000000000000000000000000000000000000000000000000000000002","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
  relock:
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0493e0","to":"0x6cC083Aed9e3ebe302A6336dBC7c921C9f03349E","data":"0xb2fb30cb00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000004563918244f40000","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
  transfer:
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0186a0","to":"0x471EcE3750Da237f93B8E339c536989b8978a438","data":"0xa9059cbb00000000000000000000000081cef0668e15639d0b101bdc3067699309d73bed0000000000000000000000000000000000000000000000004563918244f40000","nonce":7,"type":0,"chainId":42220,"gasPrice":"0x05d22cfc40"}',
} as const;

const convert = (unsignedTransaction: string, network: Network = "celo") =>
  convertCeloLedgerTransaction({ network, unsignedTransaction });

const lockedGold = "0x6cC083Aed9e3ebe302A6336dBC7c921C9f03349E";
const group = "0x81cef0668e15639D0b101bdc3067699309D73BED";
const fiveCelo = "5000000000000000000";

// Expected values follow the backend's legacy flag-on mapping
// (`celo-native-staking/ledger-live.ts`): mode per contract function, amount
// in wei, recipient the validator group or the called contract, no fees.
describe("convertCeloLedgerTransaction", () => {
  it("maps Accounts.createAccount to register", () => {
    expect(convert(payload.register)).toEqual(
      Result.succeed({
        family: "celo",
        mode: "register",
        amount: "0",
        recipient: "0x7d21685C17607338b313a7174bAb6620baD0aaB7",
      } satisfies RawCeloTransaction)
    );
  });

  it("maps LockedGold.lock to lock with the payload's value", () => {
    expect(convert(payload.lock)).toEqual(
      Result.succeed({
        family: "celo",
        mode: "lock",
        amount: fiveCelo,
        recipient: lockedGold,
      } satisfies RawCeloTransaction)
    );
  });

  it("maps Election.vote to vote for the group", () => {
    expect(convert(payload.vote)).toEqual(
      Result.succeed({
        family: "celo",
        mode: "vote",
        amount: fiveCelo,
        recipient: group,
      } satisfies RawCeloTransaction)
    );
  });

  // Ledger Live reads a revoke's `index` as its active (1) / pending (0) vote
  // marker and finds the group's position itself; the legacy mapping passed
  // the group position there instead.
  it("maps Election.revokeActive to revoke of the group's active votes", () => {
    expect(convert(payload.revoke)).toEqual(
      Result.succeed({
        family: "celo",
        mode: "revoke",
        amount: fiveCelo,
        recipient: group,
        index: 1,
      } satisfies RawCeloTransaction)
    );
  });

  it("maps LockedGold.unlock to unlock", () => {
    expect(convert(payload.unlock)).toEqual(
      Result.succeed({
        family: "celo",
        mode: "unlock",
        amount: fiveCelo,
        recipient: lockedGold,
      } satisfies RawCeloTransaction)
    );
  });

  it("maps LockedGold.withdraw to withdraw of the pending withdrawal index", () => {
    expect(convert(payload.withdraw)).toEqual(
      Result.succeed({
        family: "celo",
        mode: "withdraw",
        amount: "0",
        recipient: lockedGold,
        index: 2,
      } satisfies RawCeloTransaction)
    );
  });

  it("refuses a staking call Ledger Live has no mode for", () => {
    expect(Result.isFailure(convert(payload.relock))).toBe(true);
  });

  it("refuses a call outside the Celo staking contracts", () => {
    expect(Result.isFailure(convert(payload.transfer))).toBe(true);
  });

  it("refuses value sent with a call other than lock", () => {
    const voteWithValue = JSON.stringify({
      ...JSON.parse(payload.vote),
      value: "0x01",
    });

    expect(Result.isFailure(convert(voteWithValue))).toBe(true);
  });

  it("refuses a payload built for another chain", () => {
    const otherChain = JSON.stringify({
      ...JSON.parse(payload.vote),
      chainId: 1,
    });

    expect(Result.isFailure(convert(otherChain))).toBe(true);
  });

  it("refuses a network other than celo", () => {
    expect(Result.isFailure(convert(payload.vote, "ethereum"))).toBe(true);
  });
});
