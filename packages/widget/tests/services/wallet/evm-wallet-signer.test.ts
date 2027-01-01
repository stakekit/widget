import { describe, expect, it } from "@effect/vitest";
import { mock } from "@wagmi/connectors";
import { createConfig, createConnector, http } from "@wagmi/core";
import { Effect } from "effect";
import { zeroAddress } from "viem";
import { mainnet } from "viem/chains";

import {
  decodeBorrowEvmTransaction,
  decodeEvmTransaction,
  makeWagmiSigner,
} from "../../../src/services/wallet/internal/adapters/evm/signer.ts";
import {
  WagmiOperations,
  wagmiOperations,
} from "../../../src/services/wallet/internal/platform/wagmi-operations.ts";
import { makeWagmiActions } from "../../../src/services/wallet/internal/runtime/wagmi-actions.ts";
import { decodeWalletBroadcastResult } from "../../../src/services/wallet/wallet-transactions.ts";
import { ownedTransaction } from "../../support/connector-signer.ts";

const transaction = (fees: object) =>
  JSON.stringify({
    chainId: 1,
    data: "0x1234",
    from: zeroAddress,
    gasLimit: "21000",
    nonce: 1,
    to: zeroAddress,
    type: 2,
    value: "12",
    ...fees,
  });

const borrowTransaction = JSON.stringify({
  chainId: 1,
  data: "0x1234",
  from: zeroAddress,
  gasLimit: "21000",
  gasPrice: "7",
  to: zeroAddress,
  type: 0,
  value: "12",
});

const hash =
  "0x1111111111111111111111111111111111111111111111111111111111111111";

/** A provider's error for a request it refuses. */
const refusal = (code: number | null, message: string) =>
  Object.assign(new Error(message), code === null ? {} : { code });

/** What a wallet answers by method; an error refuses, a missing method is unknown to it. */
type WalletAnswers = Readonly<Record<string, unknown>>;

/** Signs and sends through wagmi with a connected wallet that gives `answers`. */
const sendThrough = Effect.fn("sendThrough")(function* (
  answers: WalletAnswers
) {
  const known: WalletAnswers = {
    eth_chainId: "0x1",
    eth_requestAccounts: [zeroAddress],
    ...answers,
  };
  const asked: Array<string> = [];
  const request = async ({ method }: { readonly method: string }) => {
    if (method.endsWith("_sendTransaction")) asked.push(method);
    const answer =
      known[method] ?? refusal(-32_601, `The method ${method} does not exist`);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const config = createConfig({
    chains: [mainnet],
    connectors: [
      createConnector((connectorConfig) => ({
        ...mock({ accounts: [zeroAddress] })(connectorConfig),
        getProvider: async () => ({ request }),
      })),
    ],
    multiInjectedProviderDiscovery: false,
    storage: null,
    transports: { [mainnet.id]: http() },
  });
  yield* wagmiOperations.connect(config, { connector: config.connectors[0]! });
  const actions = yield* makeWagmiActions.pipe(
    Effect.provide(WagmiOperations.layer)
  );
  const result = yield* makeWagmiSigner(actions({ config }))
    .signTransaction(
      ownedTransaction({
        address: zeroAddress,
        network: "ethereum",
        tx: transaction({ gasPrice: "7" }),
      })
    )
    .pipe(
      Effect.match({
        onFailure: (failure) => failure,
        onSuccess: (sent) => sent,
      })
    );
  return { asked, result };
});

describe("EVM wallet signer", () => {
  it.effect(
    "preserves a quoted Base Unit Amount beyond the JavaScript safe integer range",
    () =>
      Effect.gen(function* () {
        const value = "1000000000000000001";
        const decoded = yield* decodeEvmTransaction(
          transaction({ gasPrice: "7", value })
        );

        expect(decoded.value).toBe(1000000000000000001n);
      })
  );

  it.effect("decodes hex-quoted quantities as Base Unit Amounts", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeEvmTransaction(
        transaction({ gasLimit: "0x0193e0", maxFeePerGas: "0xbfa6de" })
      );

      expect(decoded.gas).toBe(103_392n);
      expect(decoded).toMatchObject({ maxFeePerGas: 12_560_094n });
    })
  );

  it.effect("prepares a legacy request and preserves its gas price", () =>
    Effect.gen(function* () {
      expect(
        yield* decodeEvmTransaction(transaction({ gasPrice: "7" }))
      ).toEqual({
        chainId: 1,
        data: "0x1234",
        gas: 21_000n,
        gasPrice: 7n,
        to: zeroAddress,
        type: "legacy",
        value: 12n,
      });
    })
  );

  it.effect("leaves the gas limit of Borrow transactions to the wallet", () =>
    Effect.gen(function* () {
      expect(yield* decodeBorrowEvmTransaction(borrowTransaction)).toEqual({
        chainId: 1,
        data: "0x1234",
        gasPrice: 7n,
        to: zeroAddress,
        type: "legacy",
        value: 12n,
      });
    })
  );

  it.effect("prepares an EIP-1559 request and preserves both fee fields", () =>
    Effect.gen(function* () {
      expect(
        yield* decodeEvmTransaction(
          transaction({ maxFeePerGas: "9", maxPriorityFeePerGas: "2" })
        )
      ).toEqual({
        chainId: 1,
        data: "0x1234",
        gas: 21_000n,
        maxFeePerGas: 9n,
        maxPriorityFeePerGas: 2n,
        to: zeroAddress,
        type: "eip1559",
        value: 12n,
      });
    })
  );

  it.effect("may send again when the wallet is on another chain", () =>
    Effect.gen(function* () {
      const { asked, result } = yield* sendThrough({
        eth_chainId: "0xa",
        eth_sendTransaction: hash,
      });

      expect(result).toMatchObject({ _tag: "WalletBroadcastError" });
      expect(asked).toEqual([]);
    })
  );

  it.effect.each([
    [
      "the balance can't pay",
      refusal(-32_000, "insufficient funds for gas * price + value"),
    ],
    [
      "the wallet hides that the balance can't pay",
      refusal(-32_603, "err: insufficient funds for transfer"),
    ],
    ["its parameters are invalid", refusal(-32_602, "Invalid params")],
    ["it would revert", refusal(3, "execution reverted: paused")],
    ["the account isn't authorized", refusal(4100, "Unauthorized")],
    [
      "the WalletConnect session is gone",
      refusal(null, "No matching key. session topic doesn't exist: 0123456789"),
    ],
  ] as const)("may send again when %s", ([, refused]) =>
    Effect.gen(function* () {
      const { asked, result } = yield* sendThrough({
        eth_sendTransaction: refused,
        // As WalletConnect's public node, which tells nothing of the wallet.
        wallet_sendTransaction: refusal(-32_603, "Internal error"),
      });

      expect(result).toMatchObject({ _tag: "WalletBroadcastError" });
      expect(asked).toEqual(["eth_sendTransaction"]);
    })
  );

  it.effect.each([
    ["the provider timed out", refusal(null, "Request timed out")],
    ["the wallet failed inside", refusal(-32_603, "Internal error")],
    ["the wallet disconnected", refusal(4900, "Disconnected")],
    ["the node already knows it", refusal(-32_000, "already known")],
  ] as const)("never asks again after %s", ([, refused]) =>
    Effect.gen(function* () {
      const { asked, result } = yield* sendThrough({
        eth_sendTransaction: refused,
        wallet_sendTransaction: refusal(4200, "Unsupported method"),
      });

      expect(result).toMatchObject({ _tag: "WalletOutcomeUnknownError" });
      expect(asked).toEqual(["eth_sendTransaction"]);
    })
  );

  it.effect.each([
    ["does not know", refusal(-32_601, "Method not found")],
    ["does not support", refusal(-32_004, "Method not supported")],
  ] as const)(
    "sends with `wallet_sendTransaction` in a wallet that %s `eth_sendTransaction`",
    ([, refused]) =>
      Effect.gen(function* () {
        expect(
          yield* sendThrough({
            eth_sendTransaction: refused,
            wallet_sendTransaction: hash,
          })
        ).toEqual({
          asked: ["eth_sendTransaction", "wallet_sendTransaction"],
          result: { broadcasted: true, signedTx: hash },
        });
      })
  );

  it.effect("cannot say what a broadcast without a hash came to", () =>
    Effect.gen(function* () {
      expect(yield* Effect.flip(decodeWalletBroadcastResult(""))).toMatchObject(
        { _tag: "WalletOutcomeUnknownError" }
      );
    })
  );

  it.effect("fails to decode a payload before asking the wallet", () =>
    Effect.gen(function* () {
      const signer = makeWagmiSigner({
        sendEvmTransaction: () => Effect.die("unused"),
        signMessage: () => Effect.die("unused"),
        signTypedData: () => Effect.die("unused"),
      });

      const decodeFailure = yield* Effect.flip(
        signer.signTransaction(
          ownedTransaction({
            address: zeroAddress,
            network: "ethereum",
            tx: "not-json",
          })
        )
      );

      expect(decodeFailure._tag).toBe("WalletDecodeError");
    })
  );
});
