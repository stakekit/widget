import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";

import { makeCosmosSigner } from "../../../src/services/wallet/internal/adapters/cosmos/signer.ts";
import { makeStellarSigner } from "../../../src/services/wallet/internal/adapters/stellar/signer.ts";
import { makeSubstrateSigner } from "../../../src/services/wallet/internal/adapters/substrate/signer.ts";
import { makeTronSigner } from "../../../src/services/wallet/internal/adapters/tron/signer.ts";
import { cosmosPayload } from "../../fixtures/payloads.ts";
import { ownedTransaction } from "../../support/connector-signer.ts";

const tronTx = JSON.stringify({
  raw_data: {
    contract: [],
    expiration: 1,
    ref_block_bytes: "00",
    ref_block_hash: "00",
    timestamp: 1,
  },
  raw_data_hex: "00",
  txID: "tron-id",
  visible: true,
});

const substrateTx = JSON.stringify({
  metadataRpc: "0x00",
  specName: "polkadot",
  specVersion: 1,
  tx: {
    address: "address",
    blockHash: "0x00",
    blockNumber: "0x01",
    era: "0x00",
    genesisHash: "0x00",
    metadataRpc: "0x00",
    method: "0x00",
    nonce: "0x00",
    signedExtensions: ["CheckNonce"],
    specVersion: "0x01",
    tip: "0x00",
    transactionVersion: "0x01",
    version: 4,
  },
});

const stellarAddress =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

describe("non-EVM wallet signers", () => {
  it.effect("normalizes a Tron signed transaction to a JSON payload", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(async () => ({ txID: "signed" }));

      expect(
        yield* makeTronSigner({
          address: () => "T1",
          signTransaction,
        }).signTransaction(
          ownedTransaction({ address: "T1", network: "tron", tx: tronTx })
        )
      ).toEqual({
        broadcasted: false,
        signedTx: JSON.stringify({ txID: "signed" }),
      });
      expect(signTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ txID: "tron-id" })
      );
    })
  );

  it.effect("fails an undecodable Tron payload before asking the wallet", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(async () => ({}));

      expect(
        (yield* Effect.flip(
          makeTronSigner({
            address: () => "T1",
            signTransaction,
          }).signTransaction(
            ownedTransaction({ address: "T1", network: "tron", tx: "{}" })
          )
        ))._tag
      ).toBe("WalletDecodeError");
      expect(signTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect.each([
    { connection: null, expected: "WalletCapabilityUnavailableError" },
    {
      connection: { address: "cosmos1other", chainId: "cosmoshub-4" },
      expected: "WalletOwnerMismatchError",
      reason: "account-changed",
    },
    {
      connection: { address: "cosmos1owner", chainId: "osmosis-1" },
      expected: "WalletOwnerMismatchError",
      reason: "network-changed",
    },
  ])(
    "asks a Cosmos wallet only for its own account: $expected $reason",
    ({ connection, expected, reason }) =>
      Effect.gen(function* () {
        const signDirect = vi.fn(() => Effect.die("unused"));
        const signer = makeCosmosSigner({
          connectorId: "keplr-extension",
          cosmosChainsMap: {
            cosmos: { network: "cosmos", chain: { chainId: "cosmoshub-4" } },
          } as never,
          currentConnection: () =>
            connection && {
              address: connection.address,
              wallet: {
                chainId: connection.chainId,
                getAccount: Effect.die("unused"),
                signDirect,
              },
            },
        });

        const failure = yield* Effect.flip(
          signer.signTransaction(
            ownedTransaction({
              address: "cosmos1owner",
              network: "cosmos",
              tx: cosmosPayload,
            })
          )
        );

        expect(failure).toMatchObject({
          _tag: expected,
          ...(reason === undefined ? {} : { reason }),
        });
        expect(signDirect).not.toHaveBeenCalled();
      })
  );

  it.effect("keeps Substrate decoding and signing failures distinct", () =>
    Effect.gen(function* () {
      const signer = makeSubstrateSigner({
        currentAddress: () => "address",
        encodeSignedExtrinsic: Effect.die("unused"),
        wallet: {
          signPayload: () => Effect.fail(new Error("rejected") as never),
        },
      });
      const sign = (tx: string) =>
        Effect.flip(
          signer.signTransaction(
            ownedTransaction({ address: "address", network: "polkadot", tx })
          )
        );

      expect((yield* sign("{}"))._tag).toBe("WalletDecodeError");
      expect((yield* sign(substrateTx))._tag).toBe("WalletSigningError");
    })
  );
});

describe("Stellar wallet signer", () => {
  it.effect(
    "signs a mainnet XDR without requiring a reported signer address",
    () =>
      Effect.gen(function* () {
        const signTransaction = vi.fn(() =>
          Effect.succeed({ signedTxXdr: "signed-xdr" })
        );

        expect(
          yield* makeStellarSigner(
            {
              id: "stellar-wallet-connect",
              signTransaction,
            },
            () => stellarAddress
          ).signTransaction(
            ownedTransaction({
              address: stellarAddress,
              network: "stellar",
              tx: "unsigned-xdr",
            })
          )
        ).toEqual({
          broadcasted: false,
          signedTx: "signed-xdr",
        });
        expect(signTransaction).toHaveBeenCalledWith({
          address: stellarAddress,
          networkPassphrase: "Public Global Stellar Network ; September 2015",
          transactionXdr: "unsigned-xdr",
        });
      })
  );

  it.effect("rejects backend Stellar testnet values", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(() =>
        Effect.succeed({ signedTxXdr: "signed-xdr" })
      );

      expect(
        yield* Effect.flip(
          makeStellarSigner(
            {
              id: "freighter",
              signTransaction,
            },
            () => stellarAddress
          ).signTransaction({
            ...ownedTransaction({
              address: stellarAddress,
              network: "stellar",
              tx: "unsigned-xdr",
            }),
            network: "stellar-testnet",
          })
        )
      ).toMatchObject({
        _tag: "WalletCapabilityUnavailableError",
        capability: "transaction",
      });
      expect(signTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect("rejects an empty signed XDR", () =>
    Effect.gen(function* () {
      expect(
        yield* Effect.flip(
          makeStellarSigner(
            {
              id: "lobstr",
              signTransaction: () => Effect.succeed({ signedTxXdr: "  " }),
            },
            () => stellarAddress
          ).signTransaction(
            ownedTransaction({
              address: stellarAddress,
              network: "stellar",
              tx: "unsigned-xdr",
            })
          )
        )
      ).toMatchObject({
        _tag: "WalletSigningError",
        cause: { operation: "stellar-sign-transaction" },
      });
    })
  );
});
