import type { RawTonTransaction } from "@ledgerhq/wallet-api-core";
import { Cell, comment as commentCell } from "@ton/core";
import { Result } from "effect";

type TonLedgerBody = Pick<RawTonTransaction, "comment" | "payload">;

const plainComment = (text: string): RawTonTransaction["comment"] => ({
  text,
  isEncrypted: false,
});

const readBody = (body: Cell): TonLedgerBody => {
  if (body.equals(Cell.EMPTY)) return { comment: plainComment("") };

  const slice = body.beginParse();
  const opcode = slice.loadUint(32);

  switch (opcode) {
    case 0: {
      const text = slice.loadStringTail();
      // Bytes that aren't text still read as some text.
      if (!commentCell(text).equals(body)) {
        throw new Error("Unsupported TON comment");
      }
      return { comment: plainComment(text) };
    }
    // Tonstakers' deposit.
    case 0x47d54391: {
      const queryId = slice.loadUintBig(64).toString();
      const appId =
        slice.remainingBits > 0 ? slice.loadUintBig(64).toString() : null;
      slice.endParse();
      return {
        comment: plainComment(""),
        payload: { type: "tonstakers-deposit", queryId, appId },
      };
    }
    // A jetton's burn, which unstakes from Tonstakers.
    case 0x595f07bc: {
      const queryId = slice.loadUintBig(64).toString();
      const amount = slice.loadCoins().toString();
      const responseDestination = slice.loadAddress().toRawString();
      const customPayload =
        slice.loadMaybeRef()?.toBoc().toString("base64") ?? null;
      slice.endParse();
      return {
        comment: plainComment(""),
        payload: {
          type: "jetton-burn",
          queryId,
          amount,
          responseDestination,
          customPayload,
        },
      };
    }
    default:
      throw new Error(`Unsupported TON message opcode: ${opcode}`);
  }
};

/**
 * Reads a base64 TON message body into the fields Ledger Live builds it from
 * again. A body they can't describe exactly fails: without its instruction, a
 * pool would only receive the amount. Ledger Live prefers a comment's text to
 * the payload, so a typed body leaves the text empty.
 *
 * `@ton/core` is large, so this module is reached only through a dynamic
 * import from the Ledger Live transaction preparer.
 */
export const readTonLedgerBody = (
  body: string
): Result.Result<TonLedgerBody, string> =>
  Result.try({
    try: () => readBody(Cell.fromBase64(body)),
    catch: String,
  });
