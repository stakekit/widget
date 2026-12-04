import { describe, expect, it } from "@effect/vitest";
import type { RawTonTransaction } from "@ledgerhq/wallet-api-core";
import { Result } from "effect";

import { convertTonLedgerTransaction } from "../../../src/services/wallet/internal/adapters/ledger/ton-ledger-transaction";

// `{ seqno, message }` exactly as `buildObjectFromMessage` serializes the
// `internal(...)` messages the TON yields build (`@ton/core` 0.62), seqno 42.
// Pool EQAREE…eYT, user EQAiIi…p3C, the user's tsTON wallet EQAzMz…7SN.
const payload = {
  // ton-nomination-pools-staking: 10 TON + 1 TON reserve, text "d".
  nominationStake:
    '{"seqno":"42","message":"te6cckEBAQEAPAAAdGIACIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIioFH01cAAAAAAAAAAAAAAAAAAAAAAAAGSx78Ic"}',
  // ton-nomination-pools-staking: 1 TON reserve, text "w".
  nominationUnstake:
    '{"seqno":"42","message":"te6cckEBAQEAOwAAcmIACIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIih3NZQAAAAAAAAAAAAAAAAAAAAAAAAd0jhM8w="}',
  // ton-whales-pools-staking: 10 TON, text "Deposit".
  whalesStake:
    '{"seqno":"42","message":"te6cckEBAQEAQgAAgGIACIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIioEqBfIAAAAAAAAAAAAAAAAAAAAAAAAERlcG9zaXQvezfv"}',
  // ton-tonstakers-staking stake: 10 TON + 1 TON reserve, op 0x47d54391, queryId 1.
  tonstakersStake:
    '{"seqno":"42","message":"te6cckEBAQEAQwAAgmIAUi2L+UIEkU28GwcZSCEHifJ/EHyGvxX8YlYzgZLPEX0oFH01cAAAAAAAAAAAAAAAAAAAR9VDkQAAAAAAAAABwZTgCw=="}',
  // ton-tonstakers-staking unstake: 1.05 TON to the tsTON wallet, burn of
  // 5 tsTON (op 0x595f07bc, queryId 0) with the options cell.
  tonstakersUnstake:
    '{"seqno":"42","message":"te6cckEBAgEAbQABzmIAGZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmh9K3UAAAAAAAAAAAAAAAAAABZXwe8AAAAAAAAAABQEqBfIAgAREREREREREREREREREREREREREREREREREREREREREUBAAEgKZ/uVA=="}',
  // 1 TON to the pool with op 0xdeadbeef and queryId 7.
  unknownOperation:
    '{"seqno":"42","message":"te6cckEBAQEAQgAAgGIACIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIih3NZQAAAAAAAAAAAAAAAAAADerb7vAAAAAAAAAAf/DHsT"}',
  // The TonConnect-style message list (`TransactionFormat.RAW`) with two messages.
  twoMessages: JSON.stringify([
    {
      address: "EQAREREREREREREREREREREREREREREREREREREREREREeYT",
      amount: "1000000000",
      payload: "te6cckEBAQEABgAACAAAAABk8tZiOw==",
    },
    {
      address: "EQAREREREREREREREREREREREREREREREREREREREREREeYT",
      amount: "1000000000",
      payload: "te6cckEBAQEABgAACAAAAAB3aOI5Rw==",
    },
  ]),
} as const;

const convert = (unsignedTransaction: string) =>
  convertTonLedgerTransaction({ network: "ton", unsignedTransaction });

const pool = "EQAREREREREREREREREREREREREREREREREREREREREREeYT";
const noComment = { isEncrypted: false, text: "" };

describe("convertTonLedgerTransaction", () => {
  it.each([
    ["nomination pool deposit", payload.nominationStake, "11000000000", "d"],
    [
      "nomination pool withdrawal",
      payload.nominationUnstake,
      "1000000000",
      "w",
    ],
    ["whales pool deposit", payload.whalesStake, "10000000000", "Deposit"],
  ])(
    "sends the %s text as a comment",
    (_, unsignedTransaction, amount, text) => {
      expect(convert(unsignedTransaction)).toEqual(
        Result.succeed({
          family: "ton",
          amount,
          recipient: pool,
          fees: "0",
          comment: { isEncrypted: false, text },
        } satisfies RawTonTransaction)
      );
    }
  );

  it("sends a Tonstakers deposit as its clear-signed payload", () => {
    expect(convert(payload.tonstakersStake)).toEqual(
      Result.succeed({
        family: "ton",
        amount: "11000000000",
        recipient: "EQCkWxfyhAkim3g2DjKQQg8T5P4g-Q1-K_jErGcDJZ4i-vqR",
        fees: "0",
        comment: noComment,
        payload: { type: "tonstakers-deposit", queryId: "1", appId: null },
      } satisfies RawTonTransaction)
    );
  });

  it("sends a tsTON burn as a jetton burn to the user's tsTON wallet", () => {
    expect(convert(payload.tonstakersUnstake)).toEqual(
      Result.succeed({
        family: "ton",
        amount: "1050000000",
        recipient: "EQAzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM7SN",
        fees: "0",
        comment: noComment,
        payload: {
          type: "jetton-burn",
          queryId: null,
          amount: "5000000000",
          responseDestination:
            "EQAiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIp3C",
          customPayload: "te6cckEBAQEAAwAAASCUQYZV",
        },
      } satisfies RawTonTransaction)
    );
  });

  it.each([
    [
      "an operation Ledger Live has no payload type for",
      payload.unknownOperation,
    ],
    ["a message list", payload.twoMessages],
    ["a message that is not a bag of cells", '{"seqno":"42","message":"AAAA"}'],
    ["a payload that is not JSON", "te6cc"],
  ])("refuses %s", (_, unsignedTransaction) => {
    expect(Result.isFailure(convert(unsignedTransaction))).toBe(true);
  });
});
