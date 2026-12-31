import { describe, expect, it, vi } from "@effect/vitest";
import { TransactionStatus } from "@safe-global/safe-apps-sdk";
import { Effect, Fiber, Schedule } from "effect";
import { zeroAddress } from "viem";

import { MemoryStorage } from "../../../src/services/persistence/page-storage.ts";
import {
  makeSafeSigner,
  type SafeTransactions,
} from "../../../src/services/wallet/internal/adapters/safe/signer.ts";
import type { YieldTransactionMeta } from "../../../src/services/wallet/wallet-transactions.ts";
import { ownedTransaction } from "../../support/connector-signer.ts";

const tx = JSON.stringify({
  chainId: 1,
  data: "0x1234",
  from: zeroAddress,
  gasLimit: "21000",
  gasPrice: "1",
  nonce: 1,
  to: zeroAddress,
  type: 0,
});

const execution = Symbol("first Execution");
const input = {
  ...ownedTransaction({ address: zeroAddress, network: "ethereum", tx }),
  execution,
  externalRequest: true,
  txMeta: { txId: "transaction" } as unknown as YieldTransactionMeta,
};
/** The user confirms the same transaction again. */
const confirmedAgain = { ...input, execution: Symbol("second Execution") };

const executed = {
  txHash: "0xsafe-hash",
  txStatus: TransactionStatus.SUCCESS,
} as const;
const pending = { txStatus: TransactionStatus.AWAITING_CONFIRMATIONS } as const;
const failed = { txStatus: TransactionStatus.FAILED } as const;
const broadcast = { broadcasted: true, signedTx: "0xsafe-hash" };

/**
 * A page's signer over what `storage` kept of earlier ones, for a Safe that
 * answers each status read with the next of `statuses`.
 */
const openPage = (storage: Storage, ...statuses: ReadonlyArray<object>) => {
  const remaining = [...statuses];
  let proposed = 0;
  const send = vi.fn<SafeTransactions["send"]>(async () => {
    proposed += 1;
    return { safeTxHash: `safe-${proposed}` };
  });
  const getBySafeTxHash = vi.fn<SafeTransactions["getBySafeTxHash"]>(
    async () => {
      const next = remaining.length > 1 ? remaining.shift() : remaining[0];
      if (next === undefined) throw new Error("No status");
      if (next instanceof Error) throw next;
      return next;
    }
  );
  const signer = makeSafeSigner({
    confirmationRetries: 3,
    confirmationSchedule: Schedule.spaced("1 millis"),
    getProvider: () => Promise.reject(new Error("unused")),
    storage: () => storage,
    transactions: { getBySafeTxHash, send },
  });
  return { getBySafeTxHash, send, signer };
};
const makeSafe = (...statuses: ReadonlyArray<object>) =>
  openPage(new MemoryStorage(), ...statuses);

describe("Safe wallet signer", () => {
  it.live("submits and polls until the Safe transaction succeeds", () =>
    Effect.gen(function* () {
      const { getBySafeTxHash, signer } = makeSafe(pending, executed);

      expect(yield* signer.signTransaction(input)).toEqual(broadcast);
      expect(getBySafeTxHash).toHaveBeenCalledTimes(2);
    })
  );

  it.live("keeps waiting when a status read fails", () =>
    Effect.gen(function* () {
      const { signer } = makeSafe(new Error("Gateway timeout"), executed);

      expect(yield* signer.signTransaction(input)).toEqual(broadcast);
    })
  );

  it.effect("does not poll past a terminal Safe failure", () =>
    Effect.gen(function* () {
      const { getBySafeTxHash, signer } = makeSafe(failed);

      const failure = yield* Effect.flip(signer.signTransaction(input));

      expect(failure._tag).toBe("WalletBroadcastError");
      expect(getBySafeTxHash).toHaveBeenCalledTimes(1);
    })
  );

  it.live("says a proposal still waits for its owners, and resumes it", () =>
    Effect.gen(function* () {
      const safe = makeSafe(pending, pending, pending, pending, executed);

      expect(
        (yield* Effect.flip(safe.signer.signTransaction(input)))._tag
      ).toBe("WalletProposalPendingError");

      expect(yield* safe.signer.signTransaction(input)).toEqual(broadcast);
      expect(safe.send).toHaveBeenCalledOnce();
    })
  );

  it.live("resumes a pending proposal the user left and confirms again", () =>
    Effect.gen(function* () {
      const safe = makeSafe(pending, pending, executed);
      const left = yield* safe.signer
        .signTransaction(input)
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* Effect.promise(() =>
        vi.waitFor(() => {
          expect(safe.getBySafeTxHash).toHaveBeenCalled();
        })
      );
      yield* Fiber.interrupt(left);

      expect(yield* safe.signer.signTransaction(confirmedAgain)).toEqual(
        broadcast
      );
      expect(safe.send).toHaveBeenCalledOnce();
    })
  );

  it.live("adopts a proposal the Safe makes after the user left", () =>
    Effect.gen(function* () {
      const safe = makeSafe(executed);
      const proposal = Promise.withResolvers<{ safeTxHash: string }>();
      safe.send.mockReturnValueOnce(proposal.promise);
      const left = yield* safe.signer
        .signTransaction(input)
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* Effect.promise(() =>
        vi.waitFor(() => {
          expect(safe.send).toHaveBeenCalled();
        })
      );
      yield* Fiber.interrupt(left);
      proposal.resolve({ safeTxHash: "late" });

      expect(yield* safe.signer.signTransaction(confirmedAgain)).toEqual(
        broadcast
      );
      expect(safe.send).toHaveBeenCalledOnce();
      expect(safe.getBySafeTxHash).toHaveBeenCalledWith("late");
    })
  );

  it.live("reports a final failure again to its Execution's Retry", () =>
    Effect.gen(function* () {
      const safe = makeSafe(failed);

      yield* Effect.flip(safe.signer.signTransaction(input));

      expect(
        (yield* Effect.flip(safe.signer.signTransaction(input)))._tag
      ).toBe("WalletBroadcastError");
      expect(safe.send).toHaveBeenCalledOnce();
    })
  );

  it.live.each([TransactionStatus.FAILED, TransactionStatus.CANCELLED])(
    "proposes again when the user confirms again after %s",
    (txStatus) =>
      Effect.gen(function* () {
        const safe = makeSafe({ txStatus }, { txStatus }, executed);

        yield* Effect.flip(safe.signer.signTransaction(input));

        expect(yield* safe.signer.signTransaction(confirmedAgain)).toEqual(
          broadcast
        );
        expect(safe.send).toHaveBeenCalledTimes(2);
        expect(safe.getBySafeTxHash).toHaveBeenLastCalledWith("safe-2");
      })
  );

  it.live(
    "proposes again on the Retry of an Execution that only followed a proposal its owners rejected",
    () =>
      Effect.gen(function* () {
        const waiting = [pending, pending, pending, pending];
        const safe = makeSafe(...waiting, pending, failed, failed, executed);
        yield* Effect.flip(safe.signer.signTransaction(input));

        expect(
          (yield* Effect.flip(safe.signer.signTransaction(confirmedAgain)))._tag
        ).toBe("WalletBroadcastError");
        expect(safe.send).toHaveBeenCalledOnce();

        expect(yield* safe.signer.signTransaction(confirmedAgain)).toEqual(
          broadcast
        );
        expect(safe.send).toHaveBeenCalledTimes(2);
        expect(safe.getBySafeTxHash).toHaveBeenLastCalledWith("safe-2");
      })
  );

  it.live("proposes again after the user declined in the Safe", () =>
    Effect.gen(function* () {
      const safe = makeSafe(executed);
      safe.send.mockRejectedValueOnce(new Error("Transaction was rejected"));

      expect(
        (yield* Effect.flip(safe.signer.signTransaction(input)))._tag
      ).toBe("WalletRequestCancelledError");
      expect(yield* safe.signer.signTransaction(input)).toEqual(broadcast);
      expect(safe.send).toHaveBeenCalledTimes(2);
    })
  );

  it.live.each([{}, { safeTxHash: "" }, { safeTxHash: 1 }, null])(
    "forgets a proposal the Safe answered without a hash: %j",
    (answer) =>
      Effect.gen(function* () {
        const safe = makeSafe(executed);
        safe.send.mockResolvedValueOnce(answer as never);

        expect(
          (yield* Effect.flip(safe.signer.signTransaction(input)))._tag
        ).toBe("WalletBroadcastError");
        expect(safe.getBySafeTxHash).not.toHaveBeenCalled();
        expect(yield* safe.signer.signTransaction(input)).toEqual(broadcast);
        expect(safe.send).toHaveBeenCalledTimes(2);
      })
  );

  it.live.each([
    {},
    { txStatus: "ARCHIVED", txHash: "0xsafe-hash" },
    { txStatus: TransactionStatus.SUCCESS, txHash: 7 },
    { txStatus: TransactionStatus.SUCCESS, txHash: null },
  ])("keeps waiting on a status it cannot read: %j", (status) =>
    Effect.gen(function* () {
      const { getBySafeTxHash, signer } = makeSafe(status, executed);

      expect(yield* signer.signTransaction(input)).toEqual(broadcast);
      expect(getBySafeTxHash).toHaveBeenCalledTimes(2);
    })
  );

  it.live("never proposes an executed transaction again", () =>
    Effect.gen(function* () {
      const safe = makeSafe(executed);

      yield* safe.signer.signTransaction(input);

      expect(yield* safe.signer.signTransaction(confirmedAgain)).toEqual(
        broadcast
      );
      expect(safe.send).toHaveBeenCalledOnce();
    })
  );

  it.live("keeps Direct Transactions that share an id apart", () =>
    Effect.gen(function* () {
      const { externalRequest: _, ...direct } = input;
      const other = JSON.stringify({ ...JSON.parse(tx), data: "0x5678" });

      const waiting = makeSafe(pending);
      yield* Effect.flip(waiting.signer.signTransaction(direct));
      yield* Effect.flip(
        waiting.signer.signTransaction({ ...direct, tx: other })
      );
      expect(waiting.send).toHaveBeenCalledTimes(2);

      // The same approval is needed again once its allowance is spent.
      const done = makeSafe(executed);
      yield* done.signer.signTransaction(direct);
      yield* done.signer.signTransaction({
        ...direct,
        execution: confirmedAgain.execution,
      });
      expect(done.send).toHaveBeenCalledTimes(2);
    })
  );

  it.live(
    "waits for a Direct Transaction's open proposal when another Flow Session needs it, under an id of its own",
    () =>
      Effect.gen(function* () {
        const { externalRequest: _, ...direct } = input;
        const safe = makeSafe(pending, pending, pending, pending, executed);
        yield* Effect.flip(safe.signer.signTransaction(direct));

        expect(
          yield* safe.signer.signTransaction({
            ...direct,
            execution: confirmedAgain.execution,
            txMeta: {
              txId: "another session's",
            } as unknown as YieldTransactionMeta,
          })
        ).toEqual(broadcast);
        expect(safe.send).toHaveBeenCalledOnce();
      })
  );

  describe("after the page is loaded again", () => {
    const itemKey =
      "sk-widget@1//safeProposals/ethereum:0x0000000000000000000000000000000000000000";
    const stored = (
      transaction: string,
      safeTxHash: string,
      executedAt: number | null = null
    ) => ({ executedAt, safeTxHash, transaction });
    const transactionOf = (txId: string) => ({
      ...confirmedAgain,
      txMeta: { txId } as unknown as YieldTransactionMeta,
    });

    it.live("follows a proposal that still waits for its owners", () =>
      Effect.gen(function* () {
        const storage = new MemoryStorage();
        yield* Effect.flip(
          openPage(storage, pending).signer.signTransaction(input)
        );
        const page = openPage(storage, pending, executed);

        expect(yield* page.signer.signTransaction(confirmedAgain)).toEqual(
          broadcast
        );
        expect(page.send).not.toHaveBeenCalled();
        expect(page.getBySafeTxHash).toHaveBeenLastCalledWith("safe-1");
      })
    );

    it.live("follows a proposal the Safe made after the user left", () =>
      Effect.gen(function* () {
        const storage = new MemoryStorage();
        const left = openPage(storage, pending);
        const proposal = Promise.withResolvers<{ safeTxHash: string }>();
        left.send.mockReturnValueOnce(proposal.promise);
        const signing = yield* left.signer
          .signTransaction(input)
          .pipe(Effect.forkChild({ startImmediately: true }));
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(left.send).toHaveBeenCalled();
          })
        );
        yield* Fiber.interrupt(signing);
        proposal.resolve({ safeTxHash: "late" });
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(storage.getItem(itemKey)).toContain("late");
          })
        );
        const page = openPage(storage, executed);

        expect(yield* page.signer.signTransaction(confirmedAgain)).toEqual(
          broadcast
        );
        expect(page.send).not.toHaveBeenCalled();
        expect(page.getBySafeTxHash).toHaveBeenLastCalledWith("late");
      })
    );

    it.live("never proposes an executed transaction again", () =>
      Effect.gen(function* () {
        const storage = new MemoryStorage();
        yield* openPage(storage, executed).signer.signTransaction(input);
        const page = openPage(storage, executed);

        expect(yield* page.signer.signTransaction(confirmedAgain)).toEqual(
          broadcast
        );
        expect(page.send).not.toHaveBeenCalled();
      })
    );

    it.live.each([TransactionStatus.FAILED, TransactionStatus.CANCELLED])(
      "proposes again once the proposal is %s, and follows the new one",
      (txStatus) =>
        Effect.gen(function* () {
          const storage = new MemoryStorage();
          yield* Effect.flip(
            openPage(storage, pending).signer.signTransaction(input)
          );
          const page = openPage(storage, { txStatus }, pending);
          page.send.mockResolvedValueOnce({ safeTxHash: "safe-2" });
          yield* Effect.flip(page.signer.signTransaction(confirmedAgain));
          expect(page.send).toHaveBeenCalledOnce();

          const next = openPage(storage, executed);
          expect(yield* next.signer.signTransaction(input)).toEqual(broadcast);
          expect(next.send).not.toHaveBeenCalled();
          expect(next.getBySafeTxHash).toHaveBeenLastCalledWith("safe-2");
        })
    );

    it.live("keeps another network's Safe apart", () =>
      Effect.gen(function* () {
        const storage = new MemoryStorage();
        yield* Effect.flip(
          openPage(storage, pending).signer.signTransaction(input)
        );
        const page = openPage(storage, executed);

        yield* page.signer.signTransaction({
          ...confirmedAgain,
          owner: { ...input.owner, network: "polygon" },
        });
        expect(page.send).toHaveBeenCalledOnce();
      })
    );

    it.live("proposes a Direct Transaction anew", () =>
      Effect.gen(function* () {
        const { externalRequest: _, ...direct } = input;
        const storage = new MemoryStorage();
        yield* Effect.flip(
          openPage(storage, pending).signer.signTransaction(direct)
        );
        const page = openPage(storage, executed);

        yield* page.signer.signTransaction(direct);
        expect(page.send).toHaveBeenCalledOnce();
      })
    );

    it.live.each(["{oops", "[1]", '[{"transaction":"yield:transaction"}]'])(
      "proposes when it can't read what was kept: %s",
      (kept) =>
        Effect.gen(function* () {
          const storage = new MemoryStorage();
          storage.setItem(itemKey, kept);
          const page = openPage(storage, executed);

          expect(yield* page.signer.signTransaction(input)).toEqual(broadcast);
          expect(page.send).toHaveBeenCalledOnce();
        })
    );

    it.live("forgets one executed long ago, never one that still waits", () =>
      Effect.gen(function* () {
        const storage = new MemoryStorage();
        storage.setItem(
          itemKey,
          JSON.stringify([
            stored("yield:waiting", "waiting-hash"),
            stored("yield:done", "done-hash", 0),
          ])
        );
        yield* openPage(storage, executed).signer.signTransaction(input);

        const page = openPage(storage, executed);
        yield* page.signer.signTransaction(transactionOf("waiting"));
        expect(page.send).not.toHaveBeenCalled();
        expect(page.getBySafeTxHash).toHaveBeenLastCalledWith("waiting-hash");
        yield* page.signer.signTransaction(transactionOf("done"));
        expect(page.send).toHaveBeenCalledOnce();
      })
    );

    // The test clock stands at 0, when `done` was executed.
    it.effect("makes room by forgetting an executed one first", () =>
      Effect.gen(function* () {
        const storage = new MemoryStorage();
        storage.setItem(
          itemKey,
          JSON.stringify([
            stored("yield:waiting", "waiting-hash"),
            stored("yield:done", "done-hash", 0),
            ...Array.from({ length: 98 }, (_, index) =>
              stored(`yield:other-${index}`, `other-hash-${index}`)
            ),
          ])
        );
        yield* openPage(storage, executed).signer.signTransaction(input);

        const page = openPage(storage, executed);
        yield* page.signer.signTransaction(transactionOf("waiting"));
        expect(page.send).not.toHaveBeenCalled();
        yield* page.signer.signTransaction(transactionOf("done"));
        expect(page.send).toHaveBeenCalledOnce();
      })
    );
  });

  it.effect("signs a message as the Safe and reads its decline", () =>
    Effect.gen(function* () {
      const request = vi.fn<(input: unknown) => Promise<string>>(
        async () => "0xsafe"
      );
      const { signMessage } = makeSafeSigner({
        getProvider: async () => ({ request }),
        transactions: { getBySafeTxHash: vi.fn(), send: vi.fn() },
      });
      if (!signMessage) return yield* Effect.die("The Safe signs no message");
      const message = { message: "hello", owner: input.owner };

      expect(yield* signMessage(message)).toBe("0xsafe");
      expect(request.mock.calls[0]?.[0]).toMatchObject({
        method: "personal_sign",
        params: ["0x68656c6c6f", zeroAddress],
      });

      request.mockRejectedValueOnce(new Error("Transaction was rejected"));
      expect(yield* Effect.flip(signMessage(message))).toMatchObject({
        _tag: "WalletRequestCancelledError",
        operation: "message",
      });
    })
  );

  it.effect("does not report an on-chain message proposal as a signature", () =>
    Effect.gen(function* () {
      const { signMessage } = makeSafeSigner({
        // The Safe's provider answers `0x` for a Safe that signs on-chain.
        getProvider: async () => ({ request: async () => "0x" }),
        transactions: { getBySafeTxHash: vi.fn(), send: vi.fn() },
      });

      expect(
        yield* Effect.flip(
          signMessage!({ message: "hello", owner: input.owner })
        )
      ).toMatchObject({ _tag: "WalletSigningError", operation: "message" });
    })
  );

  it("offers no permit signing, as no owner's signature is the Safe's", () => {
    expect(makeSafe().signer.signPermit).toBeUndefined();
  });
});
