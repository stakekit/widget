import type { RawNearTransaction } from "@ledgerhq/wallet-api-core";
import { Data, Result, Schema } from "effect";
import { hexToBytes } from "viem";

import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

/**
 * The Yield API's NEAR payload is an unsigned `Transaction`, borsh-encoded as
 * hex, carrying one `FunctionCall` on the staking pool. Ledger Live builds the
 * same call from a mode, the pool and an amount:
 * - `deposit_and_stake` → `stake` of the attached deposit
 * - `unstake({ amount })` → `unstake`
 * - `withdraw({ amount })` → `withdraw`
 * Calls without an amount (`withdraw_all`, `unstake_all`) and anything else are
 * refused. The payload carries no fee, so Ledger Live estimates it.
 */
export const convertNearLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  unsignedTransaction,
}) => {
  if (!/^(?:[0-9a-f]{2})+$/i.test(unsignedTransaction)) {
    return Result.fail("NEAR payload is not borsh transaction bytes");
  }

  return Result.try({
    try: () => decodeTransaction(hexToBytes(`0x${unsignedTransaction}`)),
    catch: (error) => {
      if (error instanceof MalformedTransaction) {
        return `Invalid NEAR transaction: ${error.message}`;
      }
      throw error;
    },
  }).pipe(
    Result.flatMap((transaction) => {
      if (!("action" in transaction)) {
        return Result.fail(
          `Unsupported NEAR transaction: ${transaction.actionCount} actions`
        );
      }
      const { action, receiverId } = transaction;
      if (action.kind === "other") {
        return Result.fail(`Unsupported NEAR action: ${action.name}`);
      }

      return toLedgerMode(action).pipe(
        Result.map(({ mode, amount }): RawNearTransaction => ({
          family: "near",
          mode,
          amount,
          recipient: receiverId,
        }))
      );
    })
  );
};

const toLedgerMode = ({
  methodName,
  args,
  deposit,
}: FunctionCall): Result.Result<
  { readonly mode: string; readonly amount: string },
  string
> => {
  switch (methodName) {
    case "deposit_and_stake":
      return deposit > 0n
        ? Result.succeed({ mode: "stake", amount: deposit.toString() })
        : Result.fail("NEAR deposit_and_stake attaches no deposit");
    case "unstake":
    case "withdraw":
      if (deposit !== 0n) {
        return Result.fail(`NEAR ${methodName} attaches a deposit`);
      }
      return readAmountArgument(args).pipe(
        Result.map((amount) => ({ mode: methodName, amount }))
      );
    default:
      return Result.fail(`Unsupported NEAR method: ${methodName}`);
  }
};

/** The pool's `{ "amount": "<yocto>" }` argument, and nothing else. */
const AmountArgument = Schema.fromJsonString(
  Schema.Struct({ amount: Schema.String.check(Schema.isPattern(/^\d+$/)) })
);

const readAmountArgument = (args: Uint8Array): Result.Result<string, string> =>
  Result.try({
    try: () => utf8.decode(args),
    catch: () => "NEAR call arguments are not UTF-8",
  }).pipe(
    Result.flatMap((text) =>
      Schema.decodeResult(AmountArgument, {
        onExcessProperty: "error",
      })(text).pipe(
        Result.mapError(() => "NEAR call arguments are not { amount }")
      )
    ),
    Result.map(({ amount }) => amount)
  );

type FunctionCall = {
  readonly methodName: string;
  readonly args: Uint8Array;
  readonly deposit: bigint;
};

type NearAction =
  | ({ readonly kind: "functionCall" } & FunctionCall)
  | { readonly kind: "other"; readonly name: string };

/** The action is decoded only when it is the sole one. */
type NearTransaction =
  | { readonly receiverId: string; readonly action: NearAction }
  | { readonly receiverId: string; readonly actionCount: number };

class MalformedTransaction extends Data.TaggedError("MalformedTransaction")<{
  readonly message: string;
}> {}

const utf8 = new TextDecoder("utf-8", { fatal: true });

const ED25519_KEY_LENGTH = 32;
const SECP256K1_KEY_LENGTH = 64;
const BLOCK_HASH_LENGTH = 32;
const FUNCTION_CALL_ACTION = 2;
/** Borsh enum indices of `Action` (nearcore `primitives/src/action`). */
const ACTION_KINDS = [
  "createAccount",
  "deployContract",
  "functionCall",
  "transfer",
  "stake",
  "addKey",
  "deleteKey",
  "deleteAccount",
  "delegate",
];

/**
 * Borsh `Transaction` (v0): signerId, publicKey, nonce, receiverId,
 * blockHash, actions. Only a sole `FunctionCall` body is decoded; any other
 * action kind is named and refused before its body is read.
 */
const decodeTransaction = (bytes: Uint8Array): NearTransaction => {
  const reader = new BorshReader(bytes);

  reader.string(); // signerId
  const keyType = reader.u8();
  if (keyType === 0) reader.bytes(ED25519_KEY_LENGTH);
  else if (keyType === 1) reader.bytes(SECP256K1_KEY_LENGTH);
  else
    throw new MalformedTransaction({ message: `unknown key type ${keyType}` });
  reader.u64(); // nonce
  const receiverId = reader.string();
  reader.bytes(BLOCK_HASH_LENGTH);

  const actionCount = reader.u32();
  if (actionCount !== 1) return { receiverId, actionCount };

  const tag = reader.u8();
  if (tag !== FUNCTION_CALL_ACTION) {
    return {
      receiverId,
      action: { kind: "other", name: ACTION_KINDS[tag] ?? `action ${tag}` },
    };
  }
  const methodName = reader.string();
  const args = reader.bytes(reader.u32());
  reader.u64(); // gas
  const deposit = reader.u128();
  reader.end();

  return {
    receiverId,
    action: { kind: "functionCall", methodName, args, deposit },
  };
};

class BorshReader {
  private offset = 0;
  private readonly view: DataView;

  constructor(private readonly input: Uint8Array) {
    this.view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  }

  bytes(length: number): Uint8Array {
    if (this.offset + length > this.input.length) {
      throw new MalformedTransaction({ message: "unexpected end of bytes" });
    }
    const slice = this.input.subarray(this.offset, this.offset + length);
    this.offset += length;
    return slice;
  }

  u8(): number {
    const start = this.offset;
    this.bytes(1);
    return this.view.getUint8(start);
  }

  u32(): number {
    const start = this.offset;
    this.bytes(4);
    return this.view.getUint32(start, true);
  }

  u64(): bigint {
    const start = this.offset;
    this.bytes(8);
    return this.view.getBigUint64(start, true);
  }

  u128(): bigint {
    const low = this.u64();
    const high = this.u64();
    return (high << 64n) | low;
  }

  string(): string {
    try {
      return utf8.decode(this.bytes(this.u32()));
    } catch (error) {
      if (error instanceof MalformedTransaction) throw error;
      throw new MalformedTransaction({ message: "string is not UTF-8" });
    }
  }

  end(): void {
    if (this.offset !== this.input.length) {
      throw new MalformedTransaction({ message: "trailing bytes" });
    }
  }
}
