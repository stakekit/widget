import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Layer, Schema } from "effect";
import { TestClock } from "effect/testing";
import {
  type Chain,
  type Client,
  createClient,
  custom,
  type EIP1193Parameters,
  http,
  HttpRequestError,
  InvalidInputRpcError,
  TransactionNotFoundError,
  type Transport,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import { mainnet } from "viem/chains";
import { vi } from "vitest";

import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../src/domain/wallet/wallet-scope.ts";
import {
  EvmRpc,
  explorerAddressUrl,
} from "../../src/services/evm-rpc/evm-rpc.ts";
import { makeConnectedWalletState } from "../fixtures/wallet-state.ts";
import { makeTestWallet } from "../support/services/wallet-service.ts";

const rpc = vi.hoisted(() => ({
  getTransaction: vi.fn(),
  getTransactionCount: vi.fn(),
  sendRawTransaction: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

vi.mock("viem/actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("viem/actions")>()),
  getTransaction: rpc.getTransaction,
  getTransactionCount: rpc.getTransactionCount,
  sendRawTransaction: rpc.sendRawTransaction,
  waitForTransactionReceipt: rpc.waitForTransactionReceipt,
}));

const hash = `0x${"ab".repeat(32)}` as const;
const owner = Schema.decodeSync(WalletAddress)(
  "0x0000000000000000000000000000000000000001"
);

const client = createClient({ chain: mainnet, transport: http() });

const provideEvmRpc = <A, E>(
  effect: Effect.Effect<A, E, EvmRpc>,
  evmClient: Client<Transport, Chain> = client
) =>
  Effect.gen(function* () {
    const wallet = yield* makeTestWallet({
      initialState: makeConnectedWalletState(
        new WalletScopeKey({ address: owner, network: "ethereum" })
      ),
      getEvmChain: (chainId) => (chainId === mainnet.id ? mainnet : undefined),
      getEvmClient: () => Effect.succeed(evmClient),
    });
    return yield* effect.pipe(
      Effect.provide(EvmRpc.layer.pipe(Layer.provide(wallet.layer)))
    );
  });

/** What the widget sent, by the account's sixth transaction. */
const data = "0xea598cb0";
const to = "0x00000000000000000000000000000000000000c0";
const sender = {
  from: "0x0000000000000000000000000000000000000001",
  nonce: 5,
} as const;
const sentTransaction = { chainId: 1, data, hash, sender, to } as const;

const timeout = () =>
  Promise.reject(new WaitForTransactionReceiptTimeoutError({ hash }));

describe("EvmRpc", () => {
  it.effect(
    "treats a rejected rebroadcast the node already holds as sent",
    () =>
      provideEvmRpc(
        Effect.gen(function* () {
          rpc.sendRawTransaction.mockRejectedValueOnce(
            new Error("already known")
          );
          rpc.getTransaction.mockResolvedValueOnce({ hash });
          const rpcService = yield* EvmRpc;

          yield* rpcService.broadcast({ chainId: 1, hash, signedTx: "0x02aa" });

          expect(rpc.getTransaction).toHaveBeenCalledWith(expect.anything(), {
            hash,
          });
        })
      )
  );

  it.effect("reports a broadcast the node refused and does not hold", () =>
    provideEvmRpc(
      Effect.gen(function* () {
        rpc.sendRawTransaction.mockRejectedValueOnce(
          new InvalidInputRpcError(new Error("underpriced"))
        );
        rpc.getTransaction.mockRejectedValueOnce(
          new TransactionNotFoundError({ hash })
        );
        const rpcService = yield* EvmRpc;

        const error = yield* rpcService
          .broadcast({ chainId: 1, hash, signedTx: "0x02aa" })
          .pipe(Effect.flip);

        expect(error._tag).toBe("EvmBroadcastRejectedError");
      })
    )
  );

  it.effect(
    "keeps a broadcast whose delivery failed ambiguous even if the node lacks it",
    () =>
      provideEvmRpc(
        Effect.gen(function* () {
          rpc.sendRawTransaction.mockRejectedValueOnce(
            new HttpRequestError({ url: "https://rpc.test" })
          );
          rpc.getTransaction.mockRejectedValueOnce(
            new TransactionNotFoundError({ hash })
          );
          const rpcService = yield* EvmRpc;

          const error = yield* rpcService
            .broadcast({ chainId: 1, hash, signedTx: "0x02aa" })
            .pipe(Effect.flip);

          expect(error._tag).toBe("EvmRpcError");
        })
      )
  );

  it.effect(
    "does not call a broadcast refused when the node could not be asked",
    () =>
      provideEvmRpc(
        Effect.gen(function* () {
          rpc.sendRawTransaction.mockRejectedValueOnce(new Error("timeout"));
          rpc.getTransaction.mockRejectedValueOnce(new Error("timeout"));
          const rpcService = yield* EvmRpc;

          const error = yield* rpcService
            .broadcast({ chainId: 1, hash, signedTx: "0x02aa" })
            .pipe(Effect.flip);

          expect(error._tag).toBe("EvmRpcError");
        })
      )
  );

  it.effect.each([
    [
      "dropped while its nonce is unspent",
      sender,
      () => Promise.resolve(5),
      { _tag: "Dropped" },
    ],
    // Mined or pending under a hash nobody found: it may have gone through.
    [
      "unknown once its nonce is spent",
      sender,
      () => Promise.resolve(6),
      { _tag: "EvmRpcError" },
    ],
    [
      "unknown when its nonce cannot be read",
      sender,
      () => Promise.reject(new Error("offline")),
      { _tag: "EvmRpcError" },
    ],
    [
      "unknown when its nonce was never known",
      null,
      () => Promise.resolve(0),
      { _tag: "EvmRpcError" },
    ],
  ] as const)(
    "calls a transaction the node forgot %s",
    ([, knownSender, count, outcome]) =>
      provideEvmRpc(
        Effect.gen(function* () {
          rpc.waitForTransactionReceipt.mockImplementationOnce(timeout);
          rpc.getTransaction.mockRejectedValueOnce(
            new TransactionNotFoundError({ hash })
          );
          rpc.getTransactionCount.mockReset().mockImplementation(count);
          const rpcService = yield* EvmRpc;

          expect(
            yield* rpcService
              .awaitOutcome({ ...sentTransaction, sender: knownSender })
              .pipe(Effect.catch(Effect.succeed))
          ).toMatchObject(outcome);
        })
      )
  );

  it.effect("finds the sender of a transaction the node learns of late", () =>
    provideEvmRpc(
      Effect.gen(function* () {
        rpc.getTransaction
          .mockRejectedValueOnce(new TransactionNotFoundError({ hash }))
          .mockResolvedValueOnce({ from: sender.from, hash, nonce: 5 });
        const rpcService = yield* EvmRpc;

        const found = yield* Effect.forkChild(
          rpcService.findSender({ chainId: 1, hash })
        );
        yield* TestClock.adjust("1 second");
        expect(yield* Fiber.join(found)).toEqual(sender);
      })
    )
  );

  it.effect("keeps waiting on a pending transaction after the timeout", () =>
    provideEvmRpc(
      Effect.gen(function* () {
        rpc.waitForTransactionReceipt.mockImplementationOnce(timeout);
        rpc.getTransaction.mockResolvedValueOnce({ hash });
        const rpcService = yield* EvmRpc;

        const error = yield* rpcService
          .awaitOutcome(sentTransaction)
          .pipe(Effect.flip);

        expect(error.operation).toBe("wait-receipt");
      })
    )
  );

  it.effect("stops polling for a receipt once nobody waits for it", () =>
    provideEvmRpc(
      Effect.gen(function* () {
        const signals: Array<AbortSignal | undefined> = [];
        rpc.waitForTransactionReceipt.mockImplementationOnce(
          (_client: unknown, options: { readonly signal?: AbortSignal }) => {
            signals.push(options.signal);
            return new Promise(() => {});
          }
        );
        const rpcService = yield* EvmRpc;
        const waiting = yield* Effect.forkChild(
          rpcService.awaitOutcome(sentTransaction)
        );
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        expect(signals.map((signal) => signal?.aborted)).toEqual([false]);

        yield* Fiber.interrupt(waiting);
        expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
      })
    )
  );

  it.effect("reports a reverted receipt", () =>
    provideEvmRpc(
      Effect.gen(function* () {
        rpc.waitForTransactionReceipt.mockResolvedValueOnce({
          status: "reverted",
        });
        const rpcService = yield* EvmRpc;

        expect(yield* rpcService.awaitOutcome(sentTransaction)).toEqual({
          _tag: "Reverted",
        });
      })
    )
  );

  describe("a transaction the user replaced in the wallet", () => {
    const finalHash = `0x${"cd".repeat(32)}` as const;
    const sent = {
      blockHash: null,
      blockNumber: null,
      from: owner,
      hash,
      input: data,
      nonce: "0x5",
      to,
      transactionIndex: null,
      type: "0x2",
      value: "0x0",
    };

    /** A node that mined `replacement` in place of `sent`, for real viem. */
    const nodeThatMined = (
      replacement: Partial<typeof sent>,
      {
        forgotten = false,
        status = "0x1",
      }: { forgotten?: boolean; status?: "0x0" | "0x1" } = {}
    ) =>
      createClient({
        chain: mainnet,
        pollingInterval: 1,
        transport: custom({
          request: ({ method, params }: EIP1193Parameters) => {
            const [asked] = (params ?? []) as ReadonlyArray<unknown>;
            switch (method) {
              case "eth_blockNumber":
                return Promise.resolve("0x10");
              case "eth_getTransactionByHash":
                return Promise.resolve(forgotten ? null : sent);
              case "eth_getTransactionBySenderAndNonce":
                return Promise.resolve({
                  ...sent,
                  blockNumber: "0x10",
                  hash: finalHash,
                  ...replacement,
                });
              case "eth_getTransactionReceipt":
                return Promise.resolve(
                  asked === finalHash
                    ? {
                        blockNumber: "0x10",
                        logs: [],
                        status,
                        transactionHash: finalHash,
                      }
                    : null
                );
              case "eth_getBlockByNumber":
                return Promise.resolve({
                  number: "0x10",
                  transactions: [
                    {
                      ...sent,
                      blockNumber: "0x10",
                      hash: finalHash,
                      ...replacement,
                    },
                  ],
                });
              default:
                return Promise.reject(new Error(`unexpected ${method}`));
            }
          },
        }),
      });

    it.effect.each([
      [
        "is confirmed by its final hash once sped up",
        nodeThatMined({}),
        { _tag: "Confirmed", hash: finalHash },
      ],
      [
        "is reverted when its faster copy reverted",
        nodeThatMined({}, { status: "0x0" }),
        { _tag: "Reverted" },
      ],
      [
        "is dropped once cancelled",
        nodeThatMined({ input: "0x", to: owner }),
        { _tag: "Dropped" },
      ],
      [
        "is dropped once another transaction took its place",
        nodeThatMined({ input: "0xdeadbeef" }),
        { _tag: "Dropped" },
      ],
      [
        "is confirmed by its final hash when the node forgot the first",
        nodeThatMined({}, { forgotten: true }),
        { _tag: "Confirmed", hash: finalHash },
      ],
      [
        "is dropped once cancelled, even if the node forgot it",
        nodeThatMined({ input: "0x", to: owner }, { forgotten: true }),
        { _tag: "Dropped" },
      ],
    ] as const)("%s", ([, node, outcome]) =>
      provideEvmRpc(
        Effect.gen(function* () {
          const viem = yield* Effect.promise(() =>
            vi.importActual<typeof import("viem/actions")>("viem/actions")
          );
          rpc.waitForTransactionReceipt.mockImplementationOnce(
            viem.waitForTransactionReceipt
          );
          const rpcService = yield* EvmRpc;

          expect(yield* rpcService.awaitOutcome(sentTransaction)).toEqual(
            outcome
          );
        }),
        node
      )
    );
  });
});

describe("explorerAddressUrl", () => {
  it("links the address on the chain's default explorer", () => {
    expect(explorerAddressUrl(mainnet, "0xabc")).toBe(
      "https://etherscan.io/address/0xabc"
    );
  });

  it("joins an explorer URL with a trailing slash", () => {
    expect(
      explorerAddressUrl(
        {
          blockExplorers: {
            default: { name: "Scan", url: "https://scan.example/" },
          },
        },
        "0xabc"
      )
    ).toBe("https://scan.example/address/0xabc");
  });

  it("has no link on a chain without an explorer", () => {
    expect(explorerAddressUrl({}, "cosmos1abc")).toBeNull();
  });
});
