import { describe, expect, it } from "@effect/vitest";
import { SignDoc, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { Effect, Fiber, Option, Queue, Result, Schema, Stream } from "effect";
import { Base64, Hex } from "effect/encoding";
import { vi } from "vitest";

import { WidgetPersistence } from "../../../src/services/persistence/widget-persistence.ts";
import type { CosmosChainsMap } from "../../../src/services/wallet/internal/adapters/cosmos/chains.ts";
import type { KeplrChainInfo } from "../../../src/services/wallet/internal/adapters/cosmos/chains/keplr-chain-info.ts";
import type { CosmosConnector } from "../../../src/services/wallet/internal/adapters/cosmos/cosmos-connector-meta.ts";
import { createCosmosConnector } from "../../../src/services/wallet/internal/adapters/cosmos/cosmos-connector.ts";
import {
  keplrExtension,
  leapExtension,
  makeExtensionWallet,
} from "../../../src/services/wallet/internal/adapters/cosmos/extension-wallet.ts";
import { makeCosmosWalletConnectWallet } from "../../../src/services/wallet/internal/adapters/cosmos/wallet-connect.ts";
import { widgetConnectorParts } from "../../../src/services/wallet/internal/adapters/wallet-signer.ts";
import type { WalletConnectProtocol } from "../../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import { WalletNotAvailableError } from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import type { WalletTransactionResult } from "../../../src/services/wallet/wallet-transactions.ts";
import { signWithConnector } from "../../support/connector-signer.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";
import {
  type FakeSignClient,
  makeFakeSignClient,
  makeTestWalletConnect,
  walletConnectSession,
} from "../../support/wallet-connect.ts";

const chainId = "cosmoshub-4";
const address = "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu";
const otherAddress = "cosmos1zg69v7ys40x77y352eufp27daufrg4ncnjqz7q";
const account = `cosmos:${chainId}:${address}`;
const methods = ["cosmos_getAccounts", "cosmos_signDirect", "cosmos_signAmino"];
const uri = "wc:proposal-1@2?relay-protocol=irn&symKey=00";
const pubkey = new Uint8Array(33).fill(2);
const signature = new Uint8Array(64).fill(7);
const wagmiChain = {
  id: chainId as unknown as number,
  name: "Cosmos Hub",
  nativeCurrency: { name: "Atom", symbol: "ATOM", decimals: 6 },
  rpcUrls: { default: { http: [""] } },
};
const osmosisChainId = "osmosis-1";
const osmosisAddress = "osmo1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5afv7ye";
const osmosisWagmiChain = {
  ...wagmiChain,
  id: osmosisChainId as unknown as number,
  name: "Osmosis",
};
const cosmosChainsMap = {
  cosmos: {
    type: "cosmos",
    network: "cosmos",
    wagmiChain,
    chain: {
      chainId,
      chainName: "cosmoshub",
      pickerName: "Cosmos",
      rpcUrls: [],
    },
  },
  osmosis: {
    type: "cosmos",
    network: "osmosis",
    wagmiChain: osmosisWagmiChain,
    chain: {
      chainId: osmosisChainId,
      chainName: "osmosis",
      pickerName: "Osmosis",
      rpcUrls: [],
    },
  },
} as unknown as Partial<CosmosChainsMap>;

const cosmosSession = (
  input: { topic?: string; expiry?: number; accounts?: string[] } = {}
) =>
  walletConnectSession({
    topic: input.topic ?? "cosmos-session",
    namespace: "cosmos",
    accounts: input.accounts ?? [account],
    methods,
    ...(input.expiry !== undefined && { expiry: input.expiry }),
  });

const WireSignDocRequest = Schema.Struct({
  signerAddress: Schema.String,
  signDoc: Schema.Struct({
    chainId: Schema.String,
    bodyBytes: Schema.String,
    authInfoBytes: Schema.String,
    accountNumber: Schema.String,
  }),
});

/** Answers `cosmos_getAccounts` with another account listed first. */
const respondAccounts: FakeSignClient["state"]["respond"] = async ({
  request,
}) => {
  if (request.method !== "cosmos_getAccounts") {
    throw new Error(`Unexpected request ${request.method}`);
  }
  return [
    {
      address: otherAddress,
      algo: "secp256k1",
      pubkey: Base64.encode(new Uint8Array(33).fill(3)),
    },
    { address, algo: "secp256k1", pubkey: Base64.encode(pubkey) },
  ];
};

const makeStorage = () => {
  const items = new Map<string, unknown>();
  let gate: Promise<void> | undefined;
  return {
    items,
    /** Holds writes until the returned release is called. */
    pauseWrites: () => {
      const paused = Promise.withResolvers<void>();
      gate = paused.promise;
      return () => {
        gate = undefined;
        paused.resolve();
      };
    },
    getItem: async (key: string) => items.get(key) ?? null,
    setItem: async (key: string, value: unknown) => {
      await gate;
      items.set(key, value);
    },
    removeItem: async (key: string) => {
      items.delete(key);
    },
  };
};

const makeConnector = ({
  chainsMap = cosmosChainsMap,
  protocol,
  storage,
}: {
  readonly chainsMap?: Partial<CosmosChainsMap>;
  readonly protocol: WalletConnectProtocol;
  readonly storage: ReturnType<typeof makeStorage>;
}) => {
  const persisted: Array<{ address: string; publicKey: string }> = [];
  const wagmiChains = Object.values(chainsMap).map((entry) => entry.wagmiChain);
  const descriptor = createCosmosConnector({
    wallet: makeCosmosWalletConnectWallet({
      iconUrl: "",
      runWalletEffect,
      walletConnectProtocol: protocol,
    }),
    cosmosChainsMap: chainsMap,
    cosmosWagmiChains: wagmiChains,
    persistPublicKey: async (input) => {
      persisted.push(input);
    },
    runWalletEffect,
  });
  const emitter = { emit: vi.fn() };
  const connector = descriptor.createConnector({} as never)({
    chains: wagmiChains,
    emitter,
    storage,
  } as never) as unknown as CosmosConnector;
  return { connector, emitter, persisted };
};

const makeFixture = Effect.fn("makeCosmosWalletConnectFixture")(function* (
  options: {
    readonly chainsMap?: Partial<CosmosChainsMap>;
    readonly sessions?: ReadonlyArray<unknown>;
    readonly request?: FakeSignClient["state"]["respond"];
    readonly storage?: ReturnType<typeof makeStorage>;
    /** Every disconnect fails, as without a relay. */
    readonly relayDown?: boolean;
  } = {}
) {
  const storage = options.storage ?? makeStorage();
  const fake = makeFakeSignClient({
    sessions: options.sessions,
    request: options.request ?? respondAccounts,
  });
  const { modal, protocol, signClient } = yield* makeTestWalletConnect(
    options.relayDown
      ? {
          ...fake,
          client: {
            ...fake.client,
            disconnect: () => Promise.reject(new Error("Relay unreachable")),
          },
        }
      : fake
  );
  return {
    ...makeConnector({
      ...(options.chainsMap === undefined
        ? {}
        : { chainsMap: options.chainsMap }),
      protocol,
      storage,
    }),
    opened: modal.opened,
    signClient,
    storage,
  };
});

type Fixture = Effect.Success<ReturnType<typeof makeFixture>>;

const connectApproved = (fixture: Fixture) =>
  Effect.gen(function* () {
    const connecting = yield* Effect.promise(() =>
      fixture.connector.connect()
    ).pipe(Effect.forkScoped);
    expect(yield* Queue.take(fixture.opened)).toBe(uri);
    fixture.signClient.approve(cosmosSession());
    return yield* Fiber.join(connecting);
  });

const decodeSigned = (result: WalletTransactionResult) => {
  if (!("signedTx" in result)) throw new Error("Nothing was signed");
  return TxRaw.decode(Result.getOrThrow(Hex.decode(result.signedTx)));
};

describe("Cosmos WalletConnect connector", () => {
  it.live(
    "presents the pairing URI and resolves the approved account for the selected chain",
    () =>
      Effect.gen(function* () {
        const fixture = yield* makeFixture();

        expect(yield* connectApproved(fixture)).toEqual({
          accounts: [address],
          chainId,
        });
        expect(fixture.signClient.state.proposals).toEqual([
          {
            requiredNamespaces: {
              cosmos: {
                chains: [`cosmos:${chainId}`],
                methods,
                events: ["chainChanged", "accountsChanged"],
              },
            },
            optionalNamespaces: {
              cosmos: {
                chains: [`cosmos:${chainId}`],
                methods: [],
                events: ["chainChanged", "accountsChanged"],
              },
            },
          },
        ]);
        expect(
          yield* Effect.promise(() => fixture.connector.getAccounts())
        ).toEqual([address]);
        // The session account's metadata, not the wallet's first account.
        expect(fixture.persisted).toEqual([
          { address, publicKey: Base64.encode(pubkey) },
        ]);
        expect(fixture.signClient.state.requests).toEqual([
          {
            topic: "cosmos-session",
            chainId: `cosmos:${chainId}`,
            request: { method: "cosmos_getAccounts", params: {} },
          },
        ]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "restores a live session holding the saved account after reload without a QR",
    () =>
      Effect.gen(function* () {
        const before = yield* makeFixture();
        yield* connectApproved(before);

        const after = yield* makeFixture({
          sessions: before.signClient.state.sessions,
          storage: before.storage,
        });

        expect(
          yield* Effect.promise(() => after.connector.isAuthorized())
        ).toBe(true);
        expect(
          yield* Effect.promise(() =>
            after.connector.connect({ isReconnecting: true })
          )
        ).toEqual({ accounts: [address], chainId });
        expect(after.signClient.state.proposals).toEqual([]);
        expect(yield* Queue.size(after.opened)).toBe(0);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "does not restore a session saved on a chain the widget no longer offers",
    () =>
      Effect.gen(function* () {
        const before = yield* makeFixture();
        yield* connectApproved(before);
        const { cosmos: _cosmos, ...withoutCosmosHub } = cosmosChainsMap;

        const after = yield* makeFixture({
          chainsMap: withoutCosmosHub,
          sessions: before.signClient.state.sessions,
          storage: before.storage,
        });

        expect(
          yield* Effect.promise(() => after.connector.isAuthorized())
        ).toBe(false);
        yield* Effect.tryPromise(() =>
          after.connector.connect({ isReconnecting: true })
        ).pipe(Effect.flip);
        expect(after.signClient.state.proposals).toEqual([]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "does not restore a saved account whose session ended, expired or lacks it",
    () =>
      Effect.gen(function* () {
        const before = yield* makeFixture();
        yield* connectApproved(before);

        for (const sessions of [
          [],
          [cosmosSession({ expiry: 1 })],
          [cosmosSession({ accounts: [`cosmos:${chainId}:${otherAddress}`] })],
        ]) {
          const after = yield* makeFixture({
            sessions,
            storage: before.storage,
          });
          expect(
            yield* Effect.promise(() => after.connector.isAuthorized())
          ).toBe(false);
        }
        const after = yield* makeFixture({ storage: before.storage });
        const failure = yield* Effect.tryPromise(() =>
          after.connector.connect({ isReconnecting: true })
        ).pipe(Effect.flip);
        expect(failure).toBeDefined();
        expect(after.signClient.state.proposals).toEqual([]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not restore after the user disconnected", () =>
    Effect.gen(function* () {
      const before = yield* makeFixture();
      yield* connectApproved(before);
      yield* Effect.promise(() => before.connector.disconnect());

      const after = yield* makeFixture({
        sessions: [cosmosSession()],
        storage: before.storage,
      });
      expect(yield* Effect.promise(() => after.connector.isAuthorized())).toBe(
        false
      );
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("emits a wagmi disconnect when the wallet ends the session", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture();
      yield* connectApproved(fixture);

      fixture.signClient.end("cosmos-session");

      expect(fixture.emitter.emit).toHaveBeenCalledWith("disconnect");
      expect(
        yield* Effect.promise(() => fixture.connector.getAccounts())
      ).toEqual([]);
      expect(fixture.signClient.state.disconnects).toEqual([]);
      expect(
        yield* Effect.promise(() => fixture.connector.isAuthorized())
      ).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "signs with cosmos_signDirect and encodes the document the wallet signed",
    () =>
      Effect.gen(function* () {
        const signDoc = SignDoc.fromPartial({
          bodyBytes: new Uint8Array([1, 2, 3]),
          authInfoBytes: new Uint8Array([4, 5]),
          chainId,
          accountNumber: 42n,
        });
        const walletBody = new Uint8Array([9, 9, 9]);
        const fixture = yield* makeFixture({
          request: async (input) => {
            if (input.request.method !== "cosmos_signDirect") {
              return respondAccounts(input);
            }
            const params = Schema.decodeUnknownSync(WireSignDocRequest)(
              input.request.params
            );
            return {
              signed: {
                ...params.signDoc,
                bodyBytes: Base64.encode(walletBody),
              },
              signature: {
                pub_key: {
                  type: "tendermint/PubKeySecp256k1",
                  value: Base64.encode(pubkey),
                },
                signature: Base64.encode(signature),
              },
            };
          },
        });
        yield* connectApproved(fixture);

        const signed = yield* signWithConnector(fixture.connector, {
          address,
          network: "cosmos",
          tx: Hex.encode(SignDoc.encode(signDoc).finish()),
        });

        expect(fixture.signClient.state.requests.at(-1)).toEqual({
          topic: "cosmos-session",
          chainId: `cosmos:${chainId}`,
          request: {
            method: "cosmos_signDirect",
            params: {
              signerAddress: address,
              signDoc: {
                chainId,
                bodyBytes: Base64.encode(signDoc.bodyBytes),
                authInfoBytes: Base64.encode(signDoc.authInfoBytes),
                accountNumber: "42",
              },
            },
          },
        });
        const tx = decodeSigned(signed);
        expect(tx.bodyBytes).toEqual(walletBody);
        expect(tx.authInfoBytes).toEqual(signDoc.authInfoBytes);
        expect(tx.signatures).toEqual([signature]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("surfaces a wallet signing rejection as a cancellation", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({
        request: async (input) => {
          if (input.request.method !== "cosmos_signDirect") {
            return respondAccounts(input);
          }
          throw { code: 4001, message: "User rejected the request" };
        },
      });
      yield* connectApproved(fixture);

      const error = yield* signWithConnector(fixture.connector, {
        address,
        network: "cosmos",
        tx: Hex.encode(
          SignDoc.encode(SignDoc.fromPartial({ chainId })).finish()
        ),
      }).pipe(Effect.flip);

      expect(error._tag).toBe("WalletRequestCancelledError");
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("disconnects only its own session topic", () =>
    Effect.gen(function* () {
      const solana = walletConnectSession({
        topic: "solana-session",
        namespace: "solana",
        accounts: ["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:payer"],
      });
      const fixture = yield* makeFixture({ sessions: [solana] });
      yield* connectApproved(fixture);

      yield* Effect.promise(() => fixture.connector.disconnect());

      expect(fixture.signClient.state.disconnects).toEqual(["cosmos-session"]);
      expect(fixture.signClient.state.sessions).toEqual([solana]);
      expect(
        yield* Effect.promise(() => fixture.connector.getAccounts())
      ).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("forgets every chain's session when the relay is unreachable", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({
        relayDown: true,
        request: async (input) =>
          input.chainId === `cosmos:${osmosisChainId}`
            ? [{ address: osmosisAddress, pubkey: Base64.encode(pubkey) }]
            : respondAccounts(input),
      });
      yield* connectApproved(fixture);
      const switching = yield* Effect.promise(async () =>
        fixture.connector.switchChain?.({
          chainId: osmosisChainId as unknown as number,
        })
      ).pipe(Effect.forkScoped);
      yield* Queue.take(fixture.opened);
      fixture.signClient.approve(
        cosmosSession({
          topic: "osmosis-session",
          accounts: [`cosmos:${osmosisChainId}:${osmosisAddress}`],
        })
      );
      yield* Fiber.join(switching);

      yield* Effect.promise(() => fixture.connector.disconnect());

      // Neither chain's session connects again without the user's approval.
      for (const [index, chain] of [chainId, osmosisChainId].entries()) {
        yield* Effect.tryPromise(() =>
          fixture.connector.connect({ chainId: chain as unknown as number })
        ).pipe(Effect.ignore, Effect.forkScoped);
        yield* Queue.take(fixture.opened);
        expect(fixture.signClient.state.proposals).toHaveLength(3 + index);
      }
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "stays disconnected when the wallet ends the session while it is being saved",
    () =>
      Effect.gen(function* () {
        const fixture = yield* makeFixture();
        const releaseWrites = fixture.storage.pauseWrites();
        const connecting = yield* Effect.tryPromise(() =>
          fixture.connector.connect()
        ).pipe(Effect.exit, Effect.forkScoped);
        expect(yield* Queue.take(fixture.opened)).toBe(uri);
        fixture.signClient.approve(cosmosSession());
        // Let the approval reach the pending storage write.
        yield* Effect.sleep("20 millis");

        fixture.signClient.end("cosmos-session");
        releaseWrites();

        expect((yield* Fiber.join(connecting))._tag).toBe("Failure");
        expect(
          yield* Effect.promise(() => fixture.connector.getAccounts())
        ).toEqual([]);
        expect(
          yield* fixture.connector.$chainWallet.pipe(
            Stream.runHead,
            Effect.map(Option.getOrNull)
          )
        ).toBeNull();
        expect(fixture.storage.items.size).toBe(0);
        expect(
          yield* Effect.promise(() => fixture.connector.isAuthorized())
        ).toBe(false);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("connects on the host's initial chain when it is requested", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture();
      const connecting = yield* Effect.promise(() =>
        fixture.connector.connect({
          chainId: osmosisChainId as unknown as number,
        })
      ).pipe(Effect.forkScoped);
      expect(yield* Queue.take(fixture.opened)).toBe(uri);
      fixture.signClient.approve(
        cosmosSession({
          accounts: [`cosmos:${osmosisChainId}:${osmosisAddress}`],
        })
      );
      fixture.signClient.state.respond = async () => [
        {
          address: osmosisAddress,
          algo: "secp256k1",
          pubkey: Base64.encode(pubkey),
        },
      ];

      expect(yield* Fiber.join(connecting)).toEqual({
        accounts: [osmosisAddress],
        chainId: osmosisChainId,
      });
      expect(
        fixture.signClient.state.proposals[0]?.requiredNamespaces?.cosmos
          ?.chains
      ).toEqual([`cosmos:${osmosisChainId}`]);
      expect(yield* Effect.promise(() => fixture.connector.getChainId())).toBe(
        osmosisChainId
      );
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "switches back to a chain approved before reload without proposing again",
    () =>
      Effect.gen(function* () {
        // Each chain's account, as the wallet reports it for that chain.
        const request: FakeSignClient["state"]["respond"] = async (input) =>
          input.chainId === `cosmos:${osmosisChainId}`
            ? [{ address: osmosisAddress, pubkey: Base64.encode(pubkey) }]
            : respondAccounts(input);
        const before = yield* makeFixture({ request });
        yield* connectApproved(before);
        const switching = yield* Effect.promise(async () =>
          before.connector.switchChain?.({
            chainId: osmosisChainId as unknown as number,
          })
        ).pipe(Effect.forkScoped);
        yield* Queue.take(before.opened);
        before.signClient.approve(
          cosmosSession({
            topic: "osmosis-session",
            accounts: [`cosmos:${osmosisChainId}:${osmosisAddress}`],
          })
        );
        yield* Fiber.join(switching);

        const after = yield* makeFixture({
          request,
          sessions: before.signClient.state.sessions,
          storage: before.storage,
        });
        expect(
          yield* Effect.promise(() =>
            after.connector.connect({ isReconnecting: true })
          )
        ).toEqual({ accounts: [osmosisAddress], chainId: osmosisChainId });
        yield* Effect.promise(async () =>
          after.connector.switchChain?.({
            chainId: chainId as unknown as number,
          })
        );

        expect(after.signClient.state.proposals).toEqual([]);
        expect(yield* Queue.size(after.opened)).toBe(0);
        expect(
          yield* Effect.promise(() => after.connector.getAccounts())
        ).toEqual([address]);
        expect(yield* Effect.promise(() => after.connector.getChainId())).toBe(
          chainId
        );
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});

describe("Cosmos extension wallets", () => {
  const osmosisChainInfo = {
    chainId: osmosisChainId,
    chainName: "Osmosis",
  } as unknown as KeplrChainInfo;

  /**
   * A Keplr-compatible extension on a fake page. It knows `knownChains`,
   * holds one account per chain, and dispatches its keystore event on the page.
   */
  const makeKeplr = Effect.fn("makeKeplr")(function* (
    options: {
      readonly knownChains?: ReadonlyArray<string>;
      readonly installed?: boolean;
    } = {}
  ) {
    const state = {
      known: new Set(options.knownChains ?? [chainId, osmosisChainId]),
      enabled: new Set<string>(),
      addresses: { [chainId]: address, [osmosisChainId]: osmosisAddress } as {
        [chain: string]: string;
      },
      rejectEnable: false,
      /** Holds a chain's `getKey` answers until the promise resolves. */
      keyGates: {} as { [chain: string]: Promise<void> },
    };
    const provider = {
      enable: vi.fn(async (chain: string) => {
        if (state.rejectEnable) throw new Error("Request rejected");
        if (!state.known.has(chain)) {
          throw new Error(`There is no chain info for ${chain}`);
        }
        state.enabled.add(chain);
      }),
      experimentalSuggestChain: vi.fn(async (chainInfo: KeplrChainInfo) => {
        state.known.add(chainInfo.chainId);
      }),
      getKey: vi.fn(async (chain: string) => {
        if (!state.enabled.has(chain)) throw new Error("Chain not enabled");
        const bech32Address = state.addresses[chain];
        await state.keyGates[chain];
        return { bech32Address, pubKey: pubkey };
      }),
      signDirect: vi.fn(),
    };
    const page = Object.assign(
      new EventTarget(),
      options.installed === false ? {} : { keplr: provider }
    );
    vi.stubGlobal("window", page);
    yield* Effect.addFinalizer(() => Effect.sync(() => vi.unstubAllGlobals()));
    return { page, provider, state };
  });

  const makeExtensionConnector = (
    storage = makeStorage(),
    options: {
      readonly chainsMap?: Partial<CosmosChainsMap>;
      /** Runs before each public-key save, which waits for it. */
      readonly beforePersist?: () => Promise<void>;
      readonly persistence?: WidgetPersistence["Service"];
      readonly extension?: typeof keplrExtension;
    } = {}
  ) => {
    const persisted: Array<{ address: string; publicKey: string }> = [];
    const emitter = { emit: vi.fn() };
    const chainsMap = options.chainsMap ?? cosmosChainsMap;
    const wagmiChains = Object.values(chainsMap).map(
      (entry) => entry.wagmiChain
    );
    const descriptor = createCosmosConnector({
      wallet: makeExtensionWallet(options.extension ?? keplrExtension, {
        chainInfos: { [osmosisChainId]: osmosisChainInfo },
        runWalletEffect,
      }),
      cosmosChainsMap: chainsMap,
      cosmosWagmiChains: wagmiChains,
      persistPublicKey: async (input) => {
        await options.beforePersist?.();
        if (options.persistence) {
          await runWalletEffect(
            options.persistence.upsertStoredPublicKey(input)
          );
        }
        persisted.push(input);
      },
      runWalletEffect,
    });
    const connector = descriptor.createConnector({} as never)({
      chains: wagmiChains,
      emitter,
      storage,
    } as never) as unknown as CosmosConnector;
    return { connector, descriptor, emitter, persisted, storage };
  };

  const switchAccount = (
    keplr: Effect.Success<ReturnType<typeof makeKeplr>>,
    chain: string,
    next: string
  ) => {
    keplr.state.addresses[chain] = next;
    keplr.page.dispatchEvent(new Event("keplr_keystorechange"));
  };

  it.effect("connects the extension's account on the requested chain", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const { connector, persisted } = makeExtensionConnector();

      expect(
        yield* Effect.promise(() =>
          connector.connect({ chainId: osmosisChainId as unknown as number })
        )
      ).toEqual({ accounts: [osmosisAddress], chainId: osmosisChainId });
      expect(keplr.provider.enable).toHaveBeenCalledWith(osmosisChainId);
      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        osmosisAddress,
      ]);
      expect(persisted).toEqual([
        { address: osmosisAddress, publicKey: Base64.encode(pubkey) },
      ]);
    }).pipe(Effect.scoped)
  );

  it.effect.each([
    { storage: "corrupt JSON", stored: "{oops" },
    { storage: "a value of another shape", stored: "[1]" },
    { storage: "a full quota", stored: null, full: true },
  ])("connects over a storage holding $storage", ({ stored, full }) =>
    Effect.gen(function* () {
      yield* makeKeplr();
      vi.stubGlobal("localStorage", {
        getItem: () => stored,
        setItem: () => {
          if (full) throw new DOMException("", "QuotaExceededError");
        },
      });
      const persistence = yield* WidgetPersistence.pipe(
        Effect.provide(WidgetPersistence.layer)
      );
      const { connector } = makeExtensionConnector(makeStorage(), {
        persistence,
      });

      expect(yield* Effect.promise(() => connector.connect())).toEqual({
        accounts: [address],
        chainId,
      });
    }).pipe(Effect.scoped)
  );

  it.effect("suggests a chain the extension lacks, then connects on it", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr({ knownChains: [chainId] });
      const { connector } = makeExtensionConnector();

      expect(
        yield* Effect.promise(() =>
          connector.connect({ chainId: osmosisChainId as unknown as number })
        )
      ).toEqual({ accounts: [osmosisAddress], chainId: osmosisChainId });
      expect(keplr.provider.experimentalSuggestChain).toHaveBeenCalledWith(
        osmosisChainInfo
      );
    }).pipe(Effect.scoped)
  );

  it.effect("fails a declined connection as a cancellation", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr({ knownChains: [chainId] });
      keplr.state.rejectEnable = true;
      const { connector } = makeExtensionConnector();

      const failure = yield* Effect.tryPromise(() =>
        connector.connect({ chainId: osmosisChainId as unknown as number })
      ).pipe(Effect.flip);

      expect(isWalletRejection(failure)).toBe(true);
      expect(keplr.provider.experimentalSuggestChain).not.toHaveBeenCalled();
      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([]);
    }).pipe(Effect.scoped)
  );

  it.effect("restores the chain it connected on after reload", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const before = makeExtensionConnector();
      yield* Effect.promise(() =>
        before.connector.connect({
          chainId: osmosisChainId as unknown as number,
        })
      );
      keplr.provider.enable.mockClear();

      const after = makeExtensionConnector(before.storage);

      expect(yield* Effect.promise(() => after.connector.isAuthorized())).toBe(
        true
      );
      expect(
        yield* Effect.promise(() =>
          after.connector.connect({ isReconnecting: true })
        )
      ).toEqual({ accounts: [osmosisAddress], chainId: osmosisChainId });
      expect(keplr.provider.enable.mock.calls).toEqual([[osmosisChainId]]);
      // The public key was saved when the account first connected.
      expect(after.persisted).toEqual([]);
    }).pipe(Effect.scoped)
  );

  it.live(
    "restores a connection while the page loads before the extension injects",
    () =>
      Effect.gen(function* () {
        const keplr = yield* makeKeplr();
        const before = makeExtensionConnector();
        yield* Effect.promise(() =>
          before.connector.connect({
            chainId: osmosisChainId as unknown as number,
          })
        );
        // After reload the page is still loading and Keplr has not injected.
        Reflect.deleteProperty(keplr.page, "keplr");
        const loadingDocument = Object.assign(new EventTarget(), {
          readyState: "loading" as DocumentReadyState,
        });
        vi.stubGlobal("document", loadingDocument);

        const after = makeExtensionConnector(before.storage);
        const authorized = after.connector.isAuthorized();
        const restored = after.connector.connect({ isReconnecting: true });
        yield* Effect.sleep("10 millis");
        Object.assign(keplr.page, { keplr: keplr.provider });
        loadingDocument.readyState = "complete";
        loadingDocument.dispatchEvent(new Event("readystatechange"));

        expect(yield* Effect.promise(() => authorized)).toBe(true);
        expect(yield* Effect.promise(() => restored)).toEqual({
          accounts: [osmosisAddress],
          chainId: osmosisChainId,
        });
      }).pipe(Effect.scoped)
  );

  it.effect(
    "keeps the connected wallet restorable when an abandoned connect is approved later",
    () =>
      Effect.gen(function* () {
        const keplr = yield* makeKeplr();
        const approval = Promise.withResolvers<void>();
        Object.assign(keplr.page, {
          leap: { ...keplr.provider, enable: () => approval.promise },
        });
        const { connector, storage } = makeExtensionConnector();
        const leap = makeExtensionConnector(storage, {
          extension: leapExtension,
        });
        const abandoned = leap.connector.connect();
        yield* Effect.promise(() => connector.connect());

        approval.resolve();
        yield* Effect.promise(() => abandoned);

        expect(yield* Effect.promise(() => connector.isAuthorized())).toBe(
          true
        );
      }).pipe(Effect.scoped)
  );

  it.effect("never restores or prompts without a saved connection", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const before = makeExtensionConnector();
      yield* Effect.promise(() => before.connector.connect());
      yield* Effect.promise(() => before.connector.disconnect());
      keplr.provider.enable.mockClear();

      const after = makeExtensionConnector(before.storage);

      expect(yield* Effect.promise(() => after.connector.isAuthorized())).toBe(
        false
      );
      yield* Effect.tryPromise(() =>
        after.connector.connect({ isReconnecting: true })
      ).pipe(Effect.flip);
      expect(keplr.provider.enable).not.toHaveBeenCalled();
    }).pipe(Effect.scoped)
  );

  it.effect("follows the account the user switches to in the extension", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const { connector, emitter } = makeExtensionConnector();
      yield* Effect.promise(() => connector.connect());

      switchAccount(keplr, chainId, otherAddress);
      yield* Effect.promise(() =>
        vi.waitFor(() => {
          expect(emitter.emit).toHaveBeenCalledWith("change", {
            accounts: [otherAddress],
          });
        })
      );

      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        otherAddress,
      ]);
      const chainWallet = yield* connector.$chainWallet.pipe(
        Stream.runHead,
        Effect.map(Option.getOrNull)
      );
      keplr.provider.signDirect.mockResolvedValue({
        signed: {
          bodyBytes: new Uint8Array([1]),
          authInfoBytes: new Uint8Array([2]),
        },
        signature: { signature: Base64.encode(signature) },
      });
      if (!chainWallet) return yield* Effect.die("Chain wallet missing");
      yield* chainWallet.signDirect(SignDoc.fromPartial({ chainId }));
      expect(keplr.provider.signDirect.mock.calls[0]?.[1]).toBe(otherAddress);
    }).pipe(Effect.scoped)
  );

  it.live("ignores an account read a chain switch superseded", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const { connector, emitter } = makeExtensionConnector();
      yield* Effect.promise(() => connector.connect());
      const held = Promise.withResolvers<void>();
      keplr.state.keyGates[chainId] = held.promise;

      switchAccount(keplr, chainId, otherAddress);
      yield* Effect.promise(async () =>
        connector.switchChain?.({
          chainId: osmosisChainId as unknown as number,
        })
      );
      held.resolve();
      yield* Effect.sleep("20 millis");

      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        osmosisAddress,
      ]);
      expect(emitter.emit).not.toHaveBeenCalledWith("change", {
        accounts: [otherAddress],
      });
    }).pipe(Effect.scoped)
  );

  it.live("stops following the account once the wallets are released", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const { connector, emitter } = makeExtensionConnector();
      yield* Effect.promise(() => connector.connect());

      widgetConnectorParts(connector)?.releaseListeners();
      switchAccount(keplr, chainId, otherAddress);
      yield* Effect.sleep("20 millis");

      expect(
        emitter.emit.mock.calls.filter(([event]) => event === "change")
      ).toEqual([]);
      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        address,
      ]);
    }).pipe(Effect.scoped)
  );

  it.effect("connects the account switched to while saving the chain", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const storage = makeStorage();
      const release = storage.pauseWrites();
      const { connector, emitter } = makeExtensionConnector(storage);
      const saving = vi.spyOn(storage, "setItem");

      const connecting = connector.connect();
      yield* Effect.promise(() =>
        vi.waitFor(() => {
          expect(saving).toHaveBeenCalled();
        })
      );
      switchAccount(keplr, chainId, otherAddress);
      yield* Effect.promise(() =>
        vi.waitFor(() => {
          expect(lastAccounts(emitter)).toEqual({ accounts: [otherAddress] });
        })
      );
      release();

      expect((yield* Effect.promise(() => connecting)).accounts).toEqual([
        otherAddress,
      ]);
      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        otherAddress,
      ]);
    }).pipe(Effect.scoped)
  );

  /** Holds public-key saves from `hold()` until its release is called. */
  const makePersistGate = () => {
    const gate = {
      persisting: false,
      held: undefined as PromiseWithResolvers<void> | undefined,
    };
    return {
      gate,
      hold: () => {
        gate.persisting = false;
        gate.held = Promise.withResolvers<void>();
        return gate.held.resolve;
      },
      beforePersist: async () => {
        gate.persisting = true;
        await gate.held?.promise;
      },
    };
  };

  /** The accounts the connector last reported to wagmi. */
  const lastAccounts = (emitter: { emit: ReturnType<typeof vi.fn> }) =>
    emitter.emit.mock.calls
      .filter(([event, data]) => event === "change" && "accounts" in data)
      .at(-1)?.[1];

  it.effect(
    "connects the account switched to while saving its public key",
    () =>
      Effect.gen(function* () {
        const keplr = yield* makeKeplr();
        const persist = makePersistGate();
        const { connector, emitter } = makeExtensionConnector(makeStorage(), {
          beforePersist: persist.beforePersist,
        });
        const release = persist.hold();

        const connecting = connector.connect();
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(persist.gate.persisting).toBe(true);
          })
        );
        switchAccount(keplr, chainId, otherAddress);
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(lastAccounts(emitter)).toEqual({ accounts: [otherAddress] });
          })
        );
        release();

        expect((yield* Effect.promise(() => connecting)).accounts).toEqual([
          otherAddress,
        ]);
        expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
          otherAddress,
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "switches chains to the account switched to while saving its public key",
    () =>
      Effect.gen(function* () {
        const keplr = yield* makeKeplr();
        const persist = makePersistGate();
        const { connector, emitter } = makeExtensionConnector(makeStorage(), {
          beforePersist: persist.beforePersist,
        });
        yield* Effect.promise(() => connector.connect());
        const release = persist.hold();

        const switching = connector.switchChain?.({
          chainId: osmosisChainId as unknown as number,
        });
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(persist.gate.persisting).toBe(true);
          })
        );
        switchAccount(keplr, osmosisChainId, otherAddress);
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(lastAccounts(emitter)).toEqual({ accounts: [otherAddress] });
          })
        );
        release();
        yield* Effect.promise(async () => switching);

        expect(lastAccounts(emitter)).toEqual({ accounts: [otherAddress] });
        expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
          otherAddress,
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect(
    "keeps the connected chain saved and followed when a switch fails",
    () =>
      Effect.gen(function* () {
        const keplr = yield* makeKeplr();
        const { connector, emitter, storage } = makeExtensionConnector();
        yield* Effect.promise(() => connector.connect());
        const locked = Promise.reject(new Error("Keplr is locked"));
        locked.catch(() => {});
        keplr.state.keyGates[osmosisChainId] = locked;

        yield* Effect.tryPromise(async () =>
          connector.switchChain?.({
            chainId: osmosisChainId as unknown as number,
          })
        ).pipe(Effect.flip);

        const reloaded = makeExtensionConnector(storage);
        expect(
          yield* Effect.promise(() =>
            reloaded.connector.connect({ isReconnecting: true })
          )
        ).toMatchObject({ chainId });
        switchAccount(keplr, chainId, otherAddress);
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(lastAccounts(emitter)).toEqual({ accounts: [otherAddress] });
          })
        );
        expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
          otherAddress,
        ]);
      }).pipe(Effect.scoped)
  );

  it.effect("does not restore a saved chain the widget no longer offers", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr();
      const before = makeExtensionConnector();
      yield* Effect.promise(() =>
        before.connector.connect({
          chainId: osmosisChainId as unknown as number,
        })
      );
      keplr.provider.enable.mockClear();

      const { osmosis: _osmosis, ...withoutOsmosis } = cosmosChainsMap;
      const after = makeExtensionConnector(before.storage, {
        chainsMap: withoutOsmosis,
      });

      expect(yield* Effect.promise(() => after.connector.isAuthorized())).toBe(
        false
      );
      yield* Effect.tryPromise(() =>
        after.connector.connect({ isReconnecting: true })
      ).pipe(Effect.flip);
      expect(keplr.provider.enable).not.toHaveBeenCalled();
    }).pipe(Effect.scoped)
  );

  it.effect(
    "signs the document directly and encodes what the extension signed",
    () =>
      Effect.gen(function* () {
        const keplr = yield* makeKeplr();
        const { connector } = makeExtensionConnector();
        yield* Effect.promise(() => connector.connect());
        const signDoc = SignDoc.fromPartial({
          bodyBytes: new Uint8Array([1, 2, 3]),
          authInfoBytes: new Uint8Array([4, 5]),
          chainId,
          accountNumber: 42n,
        });
        const walletAuthInfo = new Uint8Array([6, 6]);
        keplr.provider.signDirect.mockResolvedValue({
          signed: { ...signDoc, authInfoBytes: walletAuthInfo },
          signature: {
            pub_key: { type: "injective/PubKeyEthSecp256k1", value: "" },
            signature: Base64.encode(signature),
          },
        });

        const signed = yield* signWithConnector(connector, {
          address,
          network: "cosmos",
          tx: Hex.encode(SignDoc.encode(signDoc).finish()),
        });

        expect(keplr.provider.signDirect).toHaveBeenCalledWith(
          chainId,
          address,
          signDoc,
          {
            preferNoSetFee: false,
            preferNoSetMemo: true,
            disableBalanceCheck: true,
          }
        );
        const tx = decodeSigned(signed);
        expect(tx.bodyBytes).toEqual(signDoc.bodyBytes);
        expect(tx.authInfoBytes).toEqual(walletAuthInfo);
        expect(tx.signatures).toEqual([signature]);
      }).pipe(Effect.scoped)
  );

  it.effect("detects the extension while its provider is on the page", () =>
    Effect.gen(function* () {
      const keplr = yield* makeKeplr({ installed: false });
      const { connector, descriptor } = makeExtensionConnector();
      const { availability } = descriptor;
      if (availability._tag !== "Injected") {
        return yield* Effect.die("Keplr is not an injected wallet");
      }

      expect(yield* availability.detect).toBe(false);
      expect(
        yield* Effect.promise(() =>
          connector.connect().then(
            () => undefined,
            (error: unknown) => error
          )
        )
      ).toEqual(new WalletNotAvailableError({ walletId: "keplr-extension" }));
      Object.assign(keplr.page, { keplr: keplr.provider });
      expect(yield* availability.detect).toBe(true);
    }).pipe(Effect.scoped)
  );
});
