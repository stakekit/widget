/**
 * A Raw External Provider at the Transaction Workflow seam: the host's own
 * wallet over the real signer. It is handed each Unsigned Payload as the API
 * sent it, and its answer decides whether Steps offers to try again.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Option, Stream } from "effect";

import type { ActionTransaction } from "../../../src/domain/earn/action-models.ts";
import {
  TransactionHash,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  getWalletRoutingId,
  type WalletNetwork,
} from "../../../src/domain/wallet/network.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { describeTransactionFailure } from "../../../src/features/transaction-steps/index.ts";
import type {
  SKRawTransactionResult,
  SKRawWallet,
  SKWallet,
} from "../../../src/public-api/types.ts";
import type { ExternalProviderSnapshot } from "../../../src/services/config/external-provider-snapshot.ts";
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import type { TransactionWorkflowState } from "../../../src/services/transaction-workflow/internal/state.ts";
import { YieldTransactionWorkflowInput } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { TransactionWorkflowService } from "../../../src/services/transaction-workflow/transaction-workflow-service.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { ExternalProvider } from "../../../src/services/wallet/external-provider.ts";
import { makeExternalProviderSigner } from "../../../src/services/wallet/internal/adapters/external-provider/signer.ts";
import type { YieldActionMeta } from "../../../src/services/wallet/wallet-transactions.ts";
import { yieldApiTransactionFixture } from "../../fixtures/index.ts";
import { cosmosPayload, tonPayload } from "../../fixtures/payloads.ts";
import { makeConnectedWalletState } from "../../fixtures/wallet-state.ts";
import {
  decliningHostWallet,
  decliningRawWallet,
} from "../../support/host-wallet.ts";
import { makeTransactionWorkflowTestKit } from "../../support/transaction-workflow-test-kit.ts";

const { t } = standaloneTranslator();

const evmAddress = "0x0000000000000000000000000000000000000001";
const yieldId = YieldId.make("yield-1");
const hash = TransactionHash.make("0xbroadcast");

// Whitespace, key order and a zero priority fee: what any re-encoding loses.
const zeroPriorityFeePayload = `{ "to":"${evmAddress}", "from":"${evmAddress}","gasLimit":"21000",
  "maxPriorityFeePerGas":"0","maxFeePerGas":"24000000000","type":2,"nonce":7,"chainId":1,"value":"0","data":"0x" }`;

const rawWallet = (provider: Partial<SKRawWallet>) =>
  ({
    type: "raw",
    borrow: false,
    provider: { ...decliningRawWallet, ...provider },
  }) as const;
const genericWallet = (provider: Partial<SKWallet>) =>
  ({
    type: "generic",
    borrow: false,
    provider: { ...decliningHostWallet, ...provider },
  }) as const;

/** Runs one step through `host`'s wallet until it settles, then retries it. */
const runStep = Effect.fn("runStep")(function* (
  host: ReturnType<typeof rawWallet> | ReturnType<typeof genericWallet>,
  {
    address = evmAddress,
    network = "ethereum",
    ...transaction
  }: Partial<ActionTransaction> & {
    readonly address?: string;
    readonly network?: WalletNetwork;
  } = {}
) {
  const walletScope = new WalletScopeKey({
    address: WalletAddress.make(address),
    network,
  });
  const snapshot = {
    ...host,
    currentAddress: address,
  } satisfies ExternalProviderSnapshot;
  const signer = makeExternalProviderSigner(
    new ExternalProvider({ current: snapshot }),
    () => ({
      currentAddress: address,
      currentChain: getWalletRoutingId(network),
    })
  );
  const submitTransactionHash = vi.fn(() =>
    Effect.succeed({
      explorerUrl: null,
      hash,
      status: "BROADCASTED",
    } as never)
  );
  const kit = yield* makeTransactionWorkflowTestKit({
    initialWalletState: makeConnectedWalletState(walletScope),
    wallet: {
      signTransaction: ({ expectedOwner, ...input }) =>
        signer.signTransaction({ ...input, owner: expectedOwner }),
      signMessage: ({ expectedOwner, ...input }) =>
        signer.signMessage!({ ...input, owner: expectedOwner }),
    },
    yieldOperations: {
      getTransactionStatus: () =>
        Effect.succeed({ explorerUrl: null, status: "CONFIRMED" } as never),
      submitTransactionHash,
    },
  });
  const settled = (state: TransactionWorkflowState) =>
    state._tag === "SignFailed" || state._tag === "Completed";
  return yield* Effect.gen(function* () {
    const machine = yield* TransactionWorkflowService.use(({ make }) =>
      make(
        new YieldTransactionWorkflowInput({
          actionMeta: {
            actionId: "action",
            address,
            yieldId,
          } as unknown as YieldActionMeta,
          transactions: [
            yieldApiTransactionFixture({
              id: "step",
              status: "CREATED",
              stepIndex: 0,
              unsignedTransaction: "payload",
              ...transaction,
              network,
            }),
          ],
          walletScope,
          yieldId,
        })
      )
    );
    const execution = yield* machine.states.pipe(
      Stream.filter(settled),
      Stream.runHead,
      Effect.map(Option.getOrThrow),
      Effect.map(projectTransactionExecution)
    );
    yield* machine.dispatch({ _tag: "Retry" });
    yield* Effect.repeat(Effect.yieldNow, { times: 20 });
    return { execution, submitTransactionHash };
  }).pipe(Effect.scoped, Effect.provide(yield* Layer.build(kit.layer)));
});

describe("The Unsigned Payload", () => {
  it.effect.each([
    {
      name: "an EVM payload with a zero priority fee",
      network: "ethereum",
      address: evmAddress,
      payload: zeroPriorityFeePayload,
    },
    {
      name: "a TON payload with its bounce flag",
      network: "ton",
      address: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
      payload: tonPayload,
    },
    {
      name: "a Cosmos hex payload",
      network: "cosmos",
      address: "cosmos12z0hpqxj3txf85zlla7zqffp7n9sl8w426cmd4",
      payload: cosmosPayload,
    },
    {
      name: "a payload no decoder of the widget reads",
      network: "tezos",
      address: "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb",
      payload: " not JSON\n",
    },
  ] as const)(
    "reaches the host byte for byte: $name",
    ({ address, network, payload }) =>
      Effect.gen(function* () {
        const sendTransaction = vi.fn<SKRawWallet["sendTransaction"]>(
          async () => ({ type: "success", txHash: hash })
        );

        const { execution, submitTransactionHash } = yield* runStep(
          rawWallet({ sendTransaction }),
          { address, network, unsignedTransaction: payload }
        );

        expect(sendTransaction).toHaveBeenCalledOnce();
        const [tx, meta] = sendTransaction.mock.calls[0]!;
        expect(tx).toEqual({ network, unsignedTransaction: payload });
        expect(meta).toMatchObject({ txId: "step", yieldId });
        // Nor does a raw host ever accept an External Transaction Request.
        expect(meta).not.toHaveProperty("externalRequest");
        expect(execution).toMatchObject({ phase: "completed", failure: null });
        expect(submitTransactionHash).toHaveBeenCalledWith(
          expect.objectContaining({ payload: { hash } })
        );
      })
  );

  it.effect("is never handed to a generic host on Cosmos", () =>
    Effect.gen(function* () {
      const sendTransaction = vi.fn<SKWallet["sendTransaction"]>();

      const { execution } = yield* runStep(genericWallet({ sendTransaction }), {
        address: "cosmos12z0hpqxj3txf85zlla7zqffp7n9sl8w426cmd4",
        network: "cosmos",
        unsignedTransaction: cosmosPayload,
      });

      expect(execution.failure?._tag).toBe("WalletFailed");
      expect(sendTransaction).not.toHaveBeenCalled();
    })
  );
});

/** What a raw host answers, or how its promise rejects. */
type Answer = () => Promise<SKRawTransactionResult>;

const unknownOutcome =
  "Your wallet didn't say whether it sent the transaction. Check your wallet's history before you start again.";

describe("What Steps offers after the raw host's answer", () => {
  const tracked: Array<{ name: string; answer: Answer }> = [
    {
      name: "success",
      answer: async () => ({ type: "success", txHash: hash }),
    },
    {
      name: "an error after the broadcast",
      answer: async () => ({ type: "error", error: "Timed out", txHash: hash }),
    },
  ];
  it.effect.each(tracked)("tracks the hash after $name", ({ answer }) =>
    Effect.gen(function* () {
      const sendTransaction = vi.fn(answer);
      const { execution, submitTransactionHash } = yield* runStep(
        rawWallet({ sendTransaction })
      );

      expect(execution).toMatchObject({ phase: "completed", failure: null });
      expect(submitTransactionHash).toHaveBeenCalledOnce();
      expect(sendTransaction).toHaveBeenCalledOnce();
    })
  );

  const retried: Array<{ name: string; answer: Answer; failure: unknown }> = [
    {
      name: "cancelled",
      answer: async () => ({ type: "cancelled" }),
      failure: {
        cancelled: true,
        detail: null,
        message: "Nothing was sent. Try again when you're ready.",
      },
    },
    {
      name: "an error before the broadcast",
      answer: async () => ({ type: "error", error: "Device locked" }),
      failure: {
        cancelled: false,
        detail: "Device locked",
        message: "Your wallet couldn't complete the request. Try again.",
      },
    },
    {
      name: "an error that says it has no hash, in a shape of its own",
      answer: async () =>
        ({ type: "error", error: "Device locked", txHash: null }) as never,
      failure: {
        cancelled: false,
        detail: null,
        message: "Your wallet couldn't complete the request. Try again.",
      },
    },
  ];
  it.effect.each(retried)(
    "asks the host again after $name",
    ({ answer, failure }) =>
      Effect.gen(function* () {
        const sendTransaction = vi.fn(answer);
        const { execution } = yield* runStep(rawWallet({ sendTransaction }));

        expect(execution).toMatchObject({ retryable: true, sent: false });
        expect(describeTransactionFailure(t, execution.failure)).toEqual(
          failure
        );
        expect(sendTransaction).toHaveBeenCalledTimes(2);
      })
  );

  const final: Array<{
    name: string;
    answer: Answer;
    sent: boolean;
    detail?: string;
    message: string;
  }> = [
    {
      name: "unsupported, with the host's message",
      answer: async () => ({ type: "unsupported", message: "Update the app" }),
      sent: false,
      detail: "Update the app",
      message:
        "Your wallet doesn't support this transaction. Nothing was sent.",
    },
    {
      name: "unsupported",
      answer: async () => ({ type: "unsupported" }),
      sent: false,
      message:
        "Your wallet doesn't support this transaction. Nothing was sent.",
    },
    {
      name: "unknown",
      answer: async () => ({ type: "unknown" }),
      sent: true,
      message: unknownOutcome,
    },
    {
      name: "a rejected promise",
      answer: () => Promise.reject(new Error("Transport closed")),
      sent: true,
      message: unknownOutcome,
    },
    {
      name: "a callback that throws",
      answer: () => {
        throw new Error("Transport closed");
      },
      sent: true,
      message: unknownOutcome,
    },
    {
      name: "a result of no known type",
      answer: async () => ({ type: "pending", externalId: "1" }) as never,
      sent: true,
      message: unknownOutcome,
    },
    {
      name: "a success without its hash",
      answer: async () => ({ type: "success", txHash: "" }),
      sent: true,
      message: unknownOutcome,
    },
  ];
  it.effect.each(final)(
    "never asks the host again after $name",
    ({ answer, detail = null, message, sent }) =>
      Effect.gen(function* () {
        const sendTransaction = vi.fn(answer);
        const { execution, submitTransactionHash } = yield* runStep(
          rawWallet({ sendTransaction })
        );

        expect(execution).toMatchObject({ retryable: false, sent });
        expect(describeTransactionFailure(t, execution.failure)).toEqual({
          cancelled: false,
          detail,
          message,
        });
        expect(sendTransaction).toHaveBeenCalledOnce();
        expect(submitTransactionHash).not.toHaveBeenCalled();
      })
  );

  it.effect("still asks a generic host again after a rejected promise", () =>
    Effect.gen(function* () {
      const sendTransaction = vi.fn<SKWallet["sendTransaction"]>(() =>
        Promise.reject(new Error("Transport closed"))
      );
      const { execution } = yield* runStep(genericWallet({ sendTransaction }), {
        unsignedTransaction: zeroPriorityFeePayload,
      });

      expect(execution).toMatchObject({
        failure: { _tag: "WalletFailed", detail: "Transport closed" },
        retryable: true,
      });
      expect(sendTransaction).toHaveBeenCalledTimes(2);
    })
  );
});

describe("A step that is a message", () => {
  const message = { isMessage: true, unsignedTransaction: "Sign me" };

  it.effect("is unsupported by a raw host that signs none", () =>
    Effect.gen(function* () {
      const { execution } = yield* runStep(rawWallet({}), message);

      expect(execution).toMatchObject({
        failure: { _tag: "WalletUnsupported", detail: null },
        retryable: false,
      });
    })
  );

  it.effect("can be signed again after a raw host failed to", () =>
    Effect.gen(function* () {
      const signMessage = vi.fn<NonNullable<SKRawWallet["signMessage"]>>(() =>
        Promise.reject(new Error("Device locked"))
      );
      const { execution } = yield* runStep(rawWallet({ signMessage }), message);

      // Nothing is broadcast by signing a message.
      expect(execution).toMatchObject({ retryable: true, sent: false });
      expect(signMessage.mock.calls).toEqual([["Sign me"], ["Sign me"]]);
    })
  );
});
