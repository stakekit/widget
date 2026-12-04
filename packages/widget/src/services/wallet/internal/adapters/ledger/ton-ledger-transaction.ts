import type {
  RawTonTransaction,
  TonPayloadFormatRaw,
} from "@ledgerhq/wallet-api-core";
import { type Address, beginCell, Cell, loadMessageRelaxed } from "@ton/core";
import { Result, Schema } from "effect";

import { decodeWalletPayload } from "../decode-wallet-payload";
import { unsignedTonTransactionTonConnectCodec } from "../ton/transaction";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

const UnsignedTonTransactionFromJson = Schema.fromJsonString(
  unsignedTonTransactionTonConnectCodec
);

/**
 * The Yield API's TON payload is `{ seqno, message }`: one internal message as
 * a base64 bag of cells. Ledger Live rebuilds that message from an amount, a
 * recipient and a body it knows how to clear-sign, so the body is mapped onto
 * one of Ledger Live's TON payload kinds:
 * - op 0 + text (nomination and whales pools) → `comment`
 * - Tonstakers deposit → `tonstakers-deposit`
 * - jetton burn (Tonstakers unstake) → `jetton-burn`
 * The mapping is accepted only if Ledger Live's encoding of it is the same
 * cell as the body the Yield API built; anything else is refused.
 */
export const convertTonLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  unsignedTransaction,
}) =>
  decodeWalletPayload(UnsignedTonTransactionFromJson, unsignedTransaction).pipe(
    Result.flatMap(({ message }) =>
      Result.try({
        try: () => loadMessageRelaxed(Cell.fromBase64(message).beginParse()),
        catch: () => "TON message is not a message cell",
      })
    ),
    Result.flatMap(({ info, init, body }) => {
      if (info.type !== "internal") {
        return Result.fail("TON message is not an internal message");
      }
      if (init) {
        return Result.fail("TON message deploys a contract");
      }
      if (info.value.other && info.value.other.size > 0) {
        return Result.fail("TON message carries extra currencies");
      }

      return toLedgerBody(body).pipe(
        Result.map(({ comment, payload }): RawTonTransaction => ({
          family: "ton",
          amount: info.value.coins.toString(),
          // Ledger Live derives the bounce flag from the address form.
          recipient: info.dest.toString({ bounceable: info.bounce }),
          // Required by the schema but not a real fee: Ledger Live's
          // prepareTransaction always replaces it with its own estimate
          // (https://github.com/LedgerHQ/ledger-live/blob/4a5466d101d7b8b5d3d5171bea7e535239a872ce/libs/coin-modules/coin-ton/src/prepareTransaction.ts).
          fees: "0",
          comment: { isEncrypted: false, text: comment },
          ...(payload === undefined ? {} : { payload }),
        }))
      );
    })
  );

type LedgerBody = {
  readonly comment: string;
  readonly payload?: TonPayloadFormatRaw;
};

const TEXT_COMMENT = 0;
const TONSTAKERS_DEPOSIT = 0x47d54391;
const JETTON_BURN = 0x595f07bc;
/** Ledger Live's memo limit (coin-ton `validateMemo`). */
const MAX_COMMENT_BYTES = 120;

const toLedgerBody = (body: Cell): Result.Result<LedgerBody, string> =>
  Result.try({
    try: () => readLedgerBody(body),
    catch: () => "TON message body is malformed",
  }).pipe(
    Result.flatMap((decoded) => {
      if (decoded === undefined) {
        return Result.fail("Unsupported TON message body");
      }

      return decoded.encoded.hash().equals(body.hash())
        ? Result.succeed(decoded.body)
        : Result.fail("Ledger Live would sign a different TON message body");
    })
  );

/**
 * Reads the body the way Ledger's TON app parses it, and rebuilds it the way
 * Ledger's TON app encodes that payload (`@ton-community/ton-ledger`).
 */
const readLedgerBody = (
  body: Cell
): { readonly body: LedgerBody; readonly encoded: Cell } | undefined => {
  const slice = body.beginParse();
  if (slice.remainingBits < 32) return undefined;

  switch (slice.loadUint(32)) {
    case TEXT_COMMENT: {
      const text = slice.loadStringTail();
      slice.endParse();
      // Ledger signs non-empty printable ASCII within its memo limit.
      if (!/^[\x20-\x7e]+$/.test(text) || text.length > MAX_COMMENT_BYTES) {
        return undefined;
      }

      // Ledger stores the comment bytes inline; at most 120 ASCII bytes fit
      // the root cell, where `storeStringTail` writes the same bits.
      return {
        body: { comment: text },
        encoded: beginCell()
          .storeUint(TEXT_COMMENT, 32)
          .storeStringTail(text)
          .endCell(),
      };
    }
    case TONSTAKERS_DEPOSIT: {
      const queryId = slice.loadUintBig(64);
      const appId = slice.remainingBits > 0 ? slice.loadUintBig(64) : null;
      slice.endParse();

      const encoded = beginCell()
        .storeUint(TONSTAKERS_DEPOSIT, 32)
        .storeUint(queryId, 64);
      if (appId !== null) encoded.storeUint(appId, 64);

      return {
        body: {
          comment: "",
          payload: {
            type: "tonstakers-deposit",
            queryId: rawQueryId(queryId),
            appId: appId === null ? null : appId.toString(),
          },
        },
        encoded: encoded.endCell(),
      };
    }
    case JETTON_BURN: {
      const queryId = slice.loadUintBig(64);
      const amount = slice.loadCoins();
      const responseDestination: Address = slice.loadAddress();
      const customPayload = slice.loadMaybeRef();
      slice.endParse();

      return {
        body: {
          comment: "",
          payload: {
            type: "jetton-burn",
            queryId: rawQueryId(queryId),
            amount: amount.toString(),
            responseDestination: responseDestination.toString(),
            customPayload: customPayload?.toBoc().toString("base64") ?? null,
          },
        },
        encoded: beginCell()
          .storeUint(JETTON_BURN, 32)
          .storeUint(queryId, 64)
          .storeCoins(amount)
          .storeAddress(responseDestination)
          .storeMaybeRef(customPayload)
          .endCell(),
      };
    }
    default:
      return undefined;
  }
};

/** Ledger encodes a null query id as 0, so 0 is sent as null. */
const rawQueryId = (queryId: bigint): string | null =>
  queryId === 0n ? null : queryId.toString();
