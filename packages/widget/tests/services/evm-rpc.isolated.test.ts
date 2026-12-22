import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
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
  sendRawTransaction: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

vi.mock("viem/actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("viem/actions")>()),
  getTransaction: rpc.getTransaction,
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

  it.effect(
    "reports a transaction the node lost after the timeout as dropped",
    () =>
      provideEvmRpc(
        Effect.gen(function* () {
          rpc.waitForTransactionReceipt.mockImplementationOnce(timeout);
          rpc.getTransaction.mockRejectedValueOnce(
            new TransactionNotFoundError({ hash })
          );
          const rpcService = yield* EvmRpc;

          expect(yield* rpcService.awaitOutcome({ chainId: 1, hash })).toEqual({
            _tag: "Dropped",
          });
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
          .awaitOutcome({ chainId: 1, hash })
          .pipe(Effect.flip);

        expect(error.operation).toBe("wait-receipt");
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

        expect(yield* rpcService.awaitOutcome({ chainId: 1, hash })).toEqual({
          _tag: "Reverted",
        });
      })
    )
  );

  describe("a transaction the user replaced in the wallet", () => {
    const finalHash = `0x${"cd".repeat(32)}` as const;
    const wrapper = "0x00000000000000000000000000000000000000c0";
    const sent = {
      blockHash: null,
      blockNumber: null,
      from: owner,
      hash,
      input: "0xea598cb0",
      nonce: "0x5",
      to: wrapper,
      transactionIndex: null,
      type: "0x2",
      value: "0x0",
    };

    /** A node that mined `replacement` in place of `sent`, for real viem. */
    const nodeThatMined = (
      replacement: Partial<typeof sent>,
      status: "0x0" | "0x1" = "0x1"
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
                return Promise.resolve(sent);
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
        nodeThatMined({}, "0x0"),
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

          expect(yield* rpcService.awaitOutcome({ chainId: 1, hash })).toEqual(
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
