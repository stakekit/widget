import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { vi } from "vitest";

import { ValidatorAddress } from "../../../src/domain/identity/identifiers.ts";
import type { Network } from "../../../src/domain/network/network.ts";
import { makePrepareLedgerLiveTransaction } from "../../../src/services/wallet/internal/adapters/ledger/prepare-ledger-live-transaction.ts";
import type { YieldTransactionMeta } from "../../../src/services/wallet/wallet-transactions.ts";

const substrateMethod = vi.hoisted(() => ({
  current: {
    args: {} as Record<string, unknown>,
    method: "bond",
    section: "staking",
  },
}));

vi.mock("@polkadot/types", () => ({
  TypeRegistry: class {
    createType(type: string) {
      if (type === "Extrinsic") {
        return {
          method: {
            toHuman: () => substrateMethod.current,
          },
        };
      }

      return {};
    }

    setMetadata() {}
  },
}));

type PrepareParams = {
  family?: "borrow" | "yield";
  network: Network;
  tx: string;
  txMeta?: YieldTransactionMeta;
};

const prepared = (params: PrepareParams) =>
  makePrepareLedgerLiveTransaction.pipe(
    Effect.flatMap((prepareTransaction) =>
      prepareTransaction({ ...params, family: params.family ?? "yield" })
    )
  );

const prepare = (params: PrepareParams) => prepared(params);

const prepareFailure = (params: PrepareParams) => Effect.flip(prepared(params));

const createTxMeta = (
  overrides: Partial<YieldTransactionMeta>
): YieldTransactionMeta =>
  ({
    actionId: "action-id",
    actionType: "STAKE",
    address: "address",
    amount: "1",
    amountRaw: null,
    annotatedTransaction: null,
    gasEstimate: undefined,
    inputToken: {
      decimals: 6,
      name: "Cosmos",
      network: "cosmos",
      symbol: "ATOM",
    },
    providersDetails: [],
    rawArguments: null,
    structuredTransaction: null,
    txId: "tx-id",
    txType: "STAKE",
    ...overrides,
  }) as YieldTransactionMeta;

const validatorAddress = Schema.decodeSync(ValidatorAddress);

const tronTx = JSON.stringify({
  raw_data: {
    contract: [],
    expiration: 0,
    ref_block_bytes: "",
    ref_block_hash: "",
    timestamp: 0,
  },
  raw_data_hex: "",
  txID: "",
  visible: false,
});

const polkadotTx = JSON.stringify({
  metadataRpc: "0x00",
  specName: "polkadot",
  specVersion: 1,
  tx: {
    address: "polkadot-address",
    blockHash: "0x00",
    blockNumber: "0x00",
    era: "0x00",
    genesisHash: "0x00",
    metadataRpc: "0x00",
    method: "0x00",
    nonce: "0x00",
    signedExtensions: [],
    specVersion: "0x00",
    tip: "0x00",
    transactionVersion: "0x00",
    version: 4,
  },
});

const polkadotBondParams: PrepareParams = {
  network: "polkadot",
  tx: polkadotTx,
  txMeta: createTxMeta({
    amountRaw: "1000",
    inputToken: {
      decimals: 10,
      name: "Polkadot",
      network: "polkadot",
      symbol: "DOT",
    },
  }),
};

const evmTx = JSON.stringify({
  chainId: 1,
  data: "0x1234",
  from: "0x0000000000000000000000000000000000000001",
  gasLimit: "21000",
  gasPrice: "1",
  nonce: 7,
  to: "0x0000000000000000000000000000000000000002",
  type: 0,
  value: "0",
});

/** Messages encoded as the API does, each with the transfer Ledger Live takes. */
const tonTransfers = [
  {
    name: "a deposit into Chorus One's pool, commented `Deposit`",
    message:
      "te6cckEBAQEAQgAAgGIAIrbaQVYE6+y6x0aVW1U4GP4yLuO2DJAtVcsnoen2s2IoFrlp0AAAAAAAAAAAAAAAAAAAAAAAAERlcG9zaXRW0r3T",
    transfer: {
      amount: "12200000000",
      recipient: "EQBFbbSCrAnX2XWOjSq2qnAx_GRdx2wZIFqrlk9D0-1mxHDN",
      comment: { text: "Deposit", isEncrypted: false },
    },
  },
  {
    name: "a withdrawal from a nominator pool, commented `w`",
    message:
      "te6cckEBAQEAOwAAcmJ/iIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIih3NZQAAAAAAAAAAAAAAAAAAAAAAAAd5YKoho=",
    transfer: {
      amount: "1000000000",
      recipient: "Ef8RERERERERERERERERERERERERERERERERERERERERERlb",
      comment: { text: "w", isEncrypted: false },
    },
  },
  {
    name: "a deposit into Tonstakers",
    message:
      "te6cckEBAQEAQwAAgmIAUi2L+UIEkU28GwcZSCEHifJ/EHyGvxX8YlYzgZLPEX0oFH01cAAAAAAAAAAAAAAAAAAAR9VDkQAAAAAAAAABwZTgCw==",
    transfer: {
      amount: "11000000000",
      recipient: "EQCkWxfyhAkim3g2DjKQQg8T5P4g-Q1-K_jErGcDJZ4i-vqR",
      comment: { text: "", isEncrypted: false },
      payload: { type: "tonstakers-deposit", queryId: "1", appId: null },
    },
  },
  {
    name: "an unstake of 5 tsTON from Tonstakers, with its two options off",
    message:
      "te6cckEBAgEAbQABzmIAEREREREREREREREREREREREREREREREREREREREREREh9K3UAAAAAAAAAAAAAAAAAABZXwe8AAAAAAAAAABQEqBfIAgAZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmcBAAEgD9N8qQ==",
    transfer: {
      amount: "1050000000",
      recipient: "EQAiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIp3C",
      comment: { text: "", isEncrypted: false },
      payload: {
        type: "jetton-burn",
        queryId: "0",
        amount: "5000000000",
        responseDestination:
          "0:3333333333333333333333333333333333333333333333333333333333333333",
        customPayload: "te6cckEBAQEAAwAAASCUQYZV",
      },
    },
  },
  {
    name: "a transfer without a body",
    message:
      "te6cckEBAQEANgAAaGIAEREREREREREREREREREREREREREREREREREREREREREh3NZQAAAAAAAAAAAAAAAAAAAY8nh6",
    transfer: {
      amount: "1000000000",
      recipient: "EQAiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIp3C",
      comment: { text: "", isEncrypted: false },
    },
  },
];

/** Messages Ledger Live would send with another body than theirs. */
const tonUnsupportedMessages = [
  {
    name: "an unknown opcode, 0x12345678",
    message:
      "te6cckEBAQEAQgAAgGIAEREREREREREREREREREREREREREREREREREREREREREh3NZQAAAAAAAAAAAAAAAAAAASNFZ4AAAAAAAAAAAHi9P0",
  },
  {
    name: "a Tonstakers deposit with a byte more",
    message:
      "te6cckEBAQEARAAAhGIAUi2L+UIEkU28GwcZSCEHifJ/EHyGvxX8YlYzgZLPEX0oFH01cAAAAAAAAAAAAAAAAAAAR9VDkQAAAAAAAAABB7bg15k=",
  },
  {
    name: "a comment that isn't UTF-8",
    message:
      "te6cckEBAQEAOwAAcmIAEREREREREREREREREREREREREREREREREREREREREREh3NZQAAAAAAAAAAAAAAAAAAAAAAAA/+QOY64=",
  },
];

/** An inbound external message to the zero address. */
const tonExternalMessage =
  "te6cckEBAQEAJQAARYgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEuN2rAw==";

describe("prepareLedgerLiveTransaction", () => {
  it.effect("leaves the EVM nonce for Ledger Live to select", () =>
    Effect.gen(function* () {
      const expected = {
        amount: "0",
        data: "1234",
        family: "ethereum",
        gasLimit: "21000",
        gasPrice: "1",
        recipient: "0x0000000000000000000000000000000000000002",
      };

      expect(
        yield* prepare({ family: "borrow", network: "ethereum", tx: evmTx })
      ).toEqual(expected);
      expect(
        yield* prepare({
          network: "ethereum",
          tx: evmTx,
          txMeta: createTxMeta({}),
        })
      ).toEqual(expected);
    })
  );

  it.effect(
    "builds Tron vote counts in TRX units distributed across validators",
    () =>
      Effect.gen(function* () {
        const tx = (yield* prepare({
          network: "tron",
          tx: tronTx,
          txMeta: createTxMeta({
            amount: "1201",
            inputToken: {
              decimals: 6,
              name: "Tron",
              network: "tron",
              symbol: "TRX",
            },
            rawArguments: {
              amount: "1201",
              validatorAddresses: [
                validatorAddress("validator-1"),
                validatorAddress("validator-2"),
                validatorAddress("validator-3"),
              ],
            },
            txType: "VOTE",
          }),
        })) as {
          amount: string;
          votes: Array<{ address: string; voteCount: number }>;
        };

        expect(tx.amount).toBe("1201000000");
        expect(tx.votes).toEqual([
          { address: "validator-1", voteCount: 401 },
          { address: "validator-2", voteCount: 400 },
          { address: "validator-3", voteCount: 400 },
        ]);
      })
  );

  it.effect(
    "uses the accrued reward amount for Cosmos claim reward modes",
    () =>
      Effect.gen(function* () {
        const tx = (yield* prepare({
          network: "cosmos",
          tx: "{}",
          txMeta: createTxMeta({
            amount: "0.123456",
            rawArguments: {
              amount: "0.123456",
              validatorAddress: validatorAddress("cosmosvaloper1validator"),
            },
            txType: "CLAIM_REWARDS",
          }),
        })) as {
          amount: string;
          mode: string;
          validators: Array<{ address: string; amount: string }>;
        };

        expect(tx.mode).toBe("claimReward");
        expect(tx.amount).toBe("123456");
        expect(tx.validators).toEqual([
          { address: "cosmosvaloper1validator", amount: "123456" },
        ]);
      })
  );

  it.effect(
    "falls back to zero for Cosmos claim modes without a known reward amount",
    () =>
      Effect.gen(function* () {
        const tx = (yield* prepare({
          network: "cosmos",
          tx: "{}",
          txMeta: createTxMeta({
            amount: null,
            rawArguments: {
              validatorAddress: validatorAddress("cosmosvaloper1validator"),
            },
            txType: "CLAIM_REWARDS",
          }),
        })) as {
          amount: string;
          validators: Array<{ address: string; amount: string }>;
        };

        expect(tx.amount).toBe("0");
        expect(tx.validators).toEqual([
          { address: "cosmosvaloper1validator", amount: "0" },
        ]);
      })
  );

  it.effect("requires amount for Cosmos non-claim modes", () =>
    Effect.gen(function* () {
      expect(
        yield* prepareFailure({
          network: "cosmos",
          tx: "{}",
          txMeta: createTxMeta({
            amount: null,
            rawArguments: {
              validatorAddress: validatorAddress("cosmosvaloper1validator"),
            },
            txType: "STAKE",
          }),
        })
      ).toMatchObject({
        _tag: "LedgerTransactionPreparationError",
        message: "Missing Cosmos Ledger arguments",
      });
    })
  );

  it.effect("requires yield transaction metadata for Polkadot", () =>
    Effect.gen(function* () {
      expect(
        yield* prepareFailure({
          network: "polkadot",
          tx: polkadotTx,
        })
      ).toMatchObject({
        _tag: "LedgerTransactionPreparationError",
        message: "Missing yield transaction metadata",
      });
    })
  );

  it.effect("uses the Polkadot bond payee as Ledger reward destination", () =>
    Effect.gen(function* () {
      substrateMethod.current = {
        args: {
          payee: "Stash",
          rewardDestination: "Controller",
          value: "1,000",
        },
        method: "bond",
        section: "staking",
      };

      const tx = (yield* prepare(polkadotBondParams)) as {
        amount: string;
        rewardDestination?: string;
      };

      expect(tx.amount).toBe("1000");
      expect(tx.rewardDestination).toBe("Stash");
    })
  );

  it.effect.each(tonTransfers)(
    "hands Ledger Live $name on TON",
    ({ message, transfer }) =>
      Effect.gen(function* () {
        expect(
          yield* prepare({
            network: "ton",
            tx: JSON.stringify({ seqno: "0", message }),
            txMeta: createTxMeta({}),
          })
        ).toEqual({ family: "ton", fees: "0", ...transfer });
      })
  );

  it.effect.each(tonUnsupportedMessages)(
    "refuses $name on TON",
    ({ message }) =>
      Effect.gen(function* () {
        expect(
          yield* prepareFailure({
            network: "ton",
            tx: JSON.stringify({ seqno: "0", message }),
            txMeta: createTxMeta({}),
          })
        ).toMatchObject({
          _tag: "LedgerTransactionPreparationError",
          message: "Unsupported Ton Ledger transaction payload",
        });
      })
  );

  it.effect("rejects a TON message that is not an internal transfer", () =>
    Effect.gen(function* () {
      expect(
        yield* prepareFailure({
          network: "ton",
          tx: JSON.stringify({ seqno: 0, message: tonExternalMessage }),
          txMeta: createTxMeta({}),
        })
      ).toMatchObject({ _tag: "LedgerTransactionPreparationError" });
    })
  );
});
