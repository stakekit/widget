import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";

import type { Network } from "../../../src/domain/network/network.ts";
import { getConfig as getSubstrateConfig } from "../../../src/services/wallet/internal/adapters/substrate/config.ts";
import { signWithConnector } from "../../support/connector-signer.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";
import { unusedWalletConnectProtocol } from "../../support/wallet-connect.ts";

/**
 * `@polkadot/types` inflates a large network registry when it is evaluated, and
 * this module is the only one that imports it. Counting how often its mock
 * factory runs is therefore the assertion that matters: a connector that has
 * merely been constructed must leave the counter at zero.
 */
const evaluated = vi.hoisted(() => ({ extrinsicEncoding: 0 }));

const encodeSignedExtrinsic = vi.hoisted(() =>
  vi.fn(() => "0xencoded-extrinsic")
);

vi.mock(
  "../../../src/services/wallet/internal/adapters/substrate/extrinsic-encoding.ts",
  () => {
    evaluated.extrinsicEncoding += 1;

    return { encodeSignedExtrinsic };
  }
);

const signPayload = vi.hoisted(() =>
  vi.fn(async (): Promise<Record<string, unknown>> => ({
    id: 1,
    signature: "0xsignature",
  }))
);

/** Talisman as the extension injects it into the page. */
vi.stubGlobal("window", {
  injectedWeb3: {
    talisman: {
      enable: async () => ({
        accounts: {
          get: async () => [{ address: "polkadot-address" }],
          subscribe: () => () => undefined,
        },
        signer: { signPayload },
      }),
    },
  },
});

const substrateNetworks = new Set<Network>(["polkadot"]);

const signerPayload = {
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
};

const makeSubstrateConnector = () =>
  Effect.gen(function* () {
    const { connector: group, substrateChains } = yield* getSubstrateConfig({
      buildConnectors: true,
      enabledNetworks: substrateNetworks,
      walletConnectProtocol: unusedWalletConnectProtocol,
      runWalletEffect,
    });

    if (!group) throw new Error("Substrate connector group was not built");

    const wallet = group.wallets[1]?.({} as never);

    if (!wallet) throw new Error("Substrate wallet was not built");

    const connector = wallet.createConnector({} as never)({
      chains: substrateChains as never,
      emitter: { emit: () => undefined } as never,
      providers: [],
      storage: null,
    }) as unknown as {
      connect: () => Promise<unknown>;
    };

    yield* Effect.promise(() => connector.connect());

    return connector;
  });

const polkadotTx = JSON.stringify({
  metadataRpc: "0x00",
  specName: "polkadot",
  specVersion: 1,
  tx: signerPayload,
});

const signWithSubstrateConnector = (
  connector: Effect.Success<ReturnType<typeof makeSubstrateConnector>>
) =>
  signWithConnector(connector, {
    address: "polkadot-address",
    network: "polkadot",
    tx: polkadotTx,
  }).pipe(
    Effect.map((result) => ("signedTx" in result ? result.signedTx : result))
  );

describe("Polkadot registry lazy load", () => {
  it.live(
    "builds Substrate wallets and signs pre-encoded transactions without the registry",
    () =>
      Effect.gen(function* () {
        const connector = yield* makeSubstrateConnector();

        expect(evaluated.extrinsicEncoding).toBe(0);

        signPayload.mockResolvedValueOnce({
          id: 1,
          signature: "0xsignature",
          signedTransaction: "0xpre-encoded",
        });

        expect(yield* signWithSubstrateConnector(connector)).toBe(
          "0xpre-encoded"
        );
        expect(evaluated.extrinsicEncoding).toBe(0);
        expect(encodeSignedExtrinsic).not.toHaveBeenCalled();
      })
  );

  it.live(
    "loads the extrinsic encoder once, on the first signature that needs it",
    () =>
      Effect.gen(function* () {
        const connector = yield* makeSubstrateConnector();

        expect(yield* signWithSubstrateConnector(connector)).toBe(
          "0xencoded-extrinsic"
        );
        expect(evaluated.extrinsicEncoding).toBe(1);
        expect(encodeSignedExtrinsic).toHaveBeenCalledWith({
          metadataRpc: "0x00",
          signature: "0xsignature",
          tx: signerPayload,
        });

        expect(yield* signWithSubstrateConnector(connector)).toBe(
          "0xencoded-extrinsic"
        );
        expect(evaluated.extrinsicEncoding).toBe(1);
      })
  );

  it.live("loads the extrinsic encoder again after a failed load", () =>
    Effect.gen(function* () {
      const connector = yield* makeSubstrateConnector();
      vi.resetModules();
      vi.doMock(
        "../../../src/services/wallet/internal/adapters/substrate/extrinsic-encoding.ts",
        vi
          .fn(() => ({ encodeSignedExtrinsic }))
          .mockImplementationOnce(() => {
            throw new Error("chunk unavailable");
          })
      );

      expect(
        yield* Effect.flip(signWithSubstrateConnector(connector))
      ).toMatchObject({ _tag: "WalletSigningError" });
      expect(yield* signWithSubstrateConnector(connector)).toBe(
        "0xencoded-extrinsic"
      );
    })
  );
});
