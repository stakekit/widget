import { describe, expect, it, vi } from "@effect/vitest";
import {
  createAccountNotFound,
  createNotImplementedByWallet,
  createPermissionDenied,
  RpcError,
  RpcErrorCode,
  ServerError,
} from "@ledgerhq/wallet-api-client";
import { createConfig, http } from "@wagmi/core";
import { connect, getConnection, switchChain } from "@wagmi/core/actions";
import { Effect } from "effect";
import { createClient } from "viem";
import { avalanche, mainnet, polygon } from "viem/chains";

import { decodeInitParams } from "../../../src/services/config/init-params.ts";
import { evmChainsMap } from "../../../src/services/wallet/internal/adapters/evm/chains.ts";
import { ledgerLiveConnector } from "../../../src/services/wallet/internal/adapters/ledger/ledger-connector.ts";
import {
  type LedgerSelection,
  makeLedgerSigner,
} from "../../../src/services/wallet/internal/adapters/ledger/signer.ts";
import { connectorsForWallets } from "../../../src/services/wallet/wallet-descriptors.ts";
import { evmPayload } from "../../fixtures/payloads.ts";
import {
  ownedTransaction,
  signWithConnector,
} from "../../support/connector-signer.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";

const address = "0x1111111111111111111111111111111111111111";
const input = {
  ...ownedTransaction({ address, network: "ethereum", tx: evmPayload }),
  ledgerHwAppId: "ethereum",
};
/** What Ledger's conversion makes of `evmPayload`. */
const prepared = {
  amount: "0",
  family: "ethereum",
  recipient: address,
} as const;

const makeSigner = (
  selection: LedgerSelection | undefined = {
    account: { address, id: "ledger-account" },
    network: "ethereum",
  }
) => {
  const prepareTransaction = vi.fn(() => Effect.succeed(prepared));
  const signAndBroadcast = vi.fn<(accountId: string) => Promise<string>>(
    async () => "0xledger-hash"
  );
  const signer = makeLedgerSigner({
    prepareTransaction: prepareTransaction as never,
    selection: () => selection,
    walletApiClient: { transaction: { signAndBroadcast } } as never,
  });
  return { prepareTransaction, signAndBroadcast, signer };
};

/** An error Ledger Live's handler threw, as the Wallet API passes it on. */
const ledgerError = (name: string) =>
  Object.assign(new Error(`${name} from Ledger Live`), { name });

describe("Ledger wallet signer", () => {
  it.effect("prepares, deserializes, selects the account, and broadcasts", () =>
    Effect.gen(function* () {
      const ledger = makeSigner();

      expect(yield* ledger.signer.signTransaction(input)).toEqual({
        broadcasted: true,
        signedTx: "0xledger-hash",
      });
      expect(ledger.prepareTransaction).toHaveBeenCalledWith({
        family: "yield",
        network: "ethereum",
        tx: evmPayload,
        txMeta: input.txMeta,
      });
      expect(ledger.signAndBroadcast).toHaveBeenCalledWith(
        "ledger-account",
        expect.objectContaining({ family: "ethereum", recipient: address }),
        { hwAppId: "ethereum" }
      );
    })
  );

  it.effect("signs for a token account through the account that holds it", () =>
    Effect.gen(function* () {
      const ledger = makeSigner({
        account: { address, id: "token", parentAccountId: "parent" },
        network: "ethereum",
      });

      yield* ledger.signer.signTransaction(input);

      expect(ledger.signAndBroadcast.mock.calls[0]?.[0]).toBe("parent");
    })
  );

  it.effect("requires a selected account before preparing", () =>
    Effect.gen(function* () {
      const prepareTransaction = vi.fn();
      const signer = makeLedgerSigner({
        prepareTransaction,
        selection: () => undefined,
        walletApiClient: {} as never,
      });

      expect((yield* Effect.flip(signer.signTransaction(input)))._tag).toBe(
        "WalletCapabilityUnavailableError"
      );
      expect(prepareTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect.each([
    {
      name: "another account",
      selection: {
        account: {
          address: "0x2222222222222222222222222222222222222222",
          id: "other",
        },
        network: "ethereum",
      },
      reason: "account-changed",
    },
    {
      name: "another Network",
      selection: {
        account: { address, id: "ledger-account" },
        network: "polygon",
      },
      reason: "network-changed",
    },
  ] as const)("does not sign once $name is selected", ({ reason, selection }) =>
    Effect.gen(function* () {
      const ledger = makeSigner(selection);

      expect(
        yield* Effect.flip(ledger.signer.signTransaction(input))
      ).toMatchObject({ _tag: "WalletOwnerMismatchError", reason });
      expect(ledger.signAndBroadcast).not.toHaveBeenCalled();
    })
  );

  it.effect("asks Ledger Live nothing when the transaction can't be made", () =>
    Effect.gen(function* () {
      const ledger = makeSigner();
      ledger.prepareTransaction.mockReturnValueOnce(
        Effect.fail("invalid tx") as never
      );

      expect(
        yield* Effect.flip(ledger.signer.signTransaction(input))
      ).toMatchObject({ _tag: "WalletDecodeError" });
      expect(ledger.signAndBroadcast).not.toHaveBeenCalled();
    })
  );

  it.effect.each([
    ["the device is locked", ledgerError("LockedDeviceError")],
    [
      "the device disconnected",
      ledgerError("DisconnectedDeviceDuringOperation"),
    ],
    ["the device answers with a failure", ledgerError("TransportStatusError")],
    ["blind signing is off", ledgerError("EthAppPleaseEnableContractData")],
    ["the balance can't pay", ledgerError("NotEnoughBalance")],
    ["Ledger Live dropped the account", new Error("Account required")],
    [
      "the account is not found",
      new ServerError(createAccountNotFound("ledger-account")),
    ],
    [
      "the app has no permission to send",
      new ServerError(createPermissionDenied("transaction.signAndBroadcast")),
    ],
    [
      "this Ledger Live can't send",
      new ServerError(
        createNotImplementedByWallet("transaction.signAndBroadcast")
      ),
    ],
    [
      "this Ledger Live has no such method",
      new RpcError({
        code: RpcErrorCode.METHOD_NOT_FOUND,
        message: "method not found",
      }),
    ],
  ] as const)("may send again when %s", ([, cause]) =>
    Effect.gen(function* () {
      const ledger = makeSigner();
      ledger.signAndBroadcast.mockRejectedValue(cause);

      expect(
        yield* Effect.flip(ledger.signer.signTransaction(input))
      ).toMatchObject({ _tag: "WalletBroadcastError" });
    })
  );

  it.effect.each([
    ["the broadcast timed out", new Error("timeout of 60000ms exceeded")],
    ["the network went down", ledgerError("NetworkDown")],
    ["Ledger's node failed", ledgerError("LedgerAPI5xx")],
    [
      "the node refused the signed transaction",
      ledgerError("InvalidTransactionError"),
    ],
    [
      "the Wallet API could not read a value",
      new RpcError({
        code: RpcErrorCode.INVALID_PARAMS,
        message: "invalid params",
      }),
    ],
    ["a failure without detail", undefined],
  ] as const)("never asks again after %s", ([, cause]) =>
    Effect.gen(function* () {
      const ledger = makeSigner();
      ledger.signAndBroadcast.mockRejectedValue(cause);

      expect(
        yield* Effect.flip(ledger.signer.signTransaction(input))
      ).toMatchObject({ _tag: "WalletOutcomeUnknownError" });
    })
  );
});

const otherAddress = "0xBBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB";

/** Ledger Live's Wallet API over `window`, holding `accounts`. */
const openLedgerLive = (
  accounts: ReadonlyArray<{
    readonly address: string;
    readonly currency: string;
  }>
) => {
  const listeners = new Set<(event: { readonly data: string }) => void>();
  const results: Readonly<Record<string, unknown>> = {
    "currency.list": {
      currencies: ["ethereum", "polygon", "avalanche_c_chain"].map((id) => ({
        type: "CryptoCurrency",
        id,
        ticker: id,
        name: id,
        family: "ethereum",
        color: "#000000",
        decimals: 18,
      })),
    },
    "account.list": {
      rawAccounts: accounts.map((account) => ({
        ...account,
        id: `${account.currency}:${account.address}`,
        name: account.currency,
        balance: "1",
        spendableBalance: "1",
        blockHeight: 1,
        lastSyncDate: "2026-01-01T00:00:00.000Z",
      })),
    },
    "transaction.signAndBroadcast": { transactionHash: "0xledger-hash" },
  };
  vi.stubGlobal("window", {
    location: { origin: "https://host.test" },
    addEventListener: (
      _: string,
      listener: (event: { readonly data: string }) => void
    ) => listeners.add(listener),
    removeEventListener: (
      _: string,
      listener: (event: { readonly data: string }) => void
    ) => listeners.delete(listener),
    ElectronWebview: {
      postMessage: (message: string) => {
        const { id, method } = JSON.parse(message) as {
          readonly id?: string;
          readonly method: string;
        };
        if (id === undefined) return;
        const data = JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: results[method],
        });
        queueMicrotask(() => {
          for (const listener of listeners) listener({ data });
        });
      },
    },
  });
};

/** The widget's Ledger Live connector, opened by a link with `query`. */
const connectLedgerLive = Effect.fn("connectLedgerLive")(function* (
  accounts: Parameters<typeof openLedgerLive>[0],
  query = ""
) {
  yield* Effect.acquireRelease(
    Effect.sync(() => openLedgerLive(accounts)),
    () => Effect.sync(() => vi.unstubAllGlobals())
  );
  const { ethereum, polygon: polygonEntry } = evmChainsMap;
  const wallets = yield* ledgerLiveConnector({
    enabledChainsMap: {
      evm: {
        ethereum,
        polygon: polygonEntry,
        "avalanche-c": evmChainsMap["avalanche-c"],
      },
      cosmos: {},
      misc: {},
      substrate: {},
    },
    isLedgerDappBrowser: true,
    queryParams: decodeInitParams({
      externalProviderInitToken: null,
      href: `https://host.test/?${query}`,
    }),
    runWalletEffect,
  });
  const config = createConfig({
    chains: [mainnet, polygon, avalanche],
    client: ({ chain }) => createClient({ chain, transport: http() }),
    connectors: connectorsForWallets([wallets], {
      appName: "Ledger",
      projectId: "ledger",
    }),
    multiInjectedProviderDiscovery: false,
    storage: null,
  });
  const connector = config.connectors[0]!;
  yield* Effect.promise(() => connect(config, { connector }));
  return { config, connector };
});

describe("Ledger Live connector", () => {
  it.live(
    "keeps signing after a switch to a network without an account fails",
    () =>
      Effect.gen(function* () {
        const { config, connector } = yield* connectLedgerLive([
          { address, currency: "ethereum" },
        ]);

        const refused = yield* Effect.promise(() =>
          switchChain(config, { chainId: polygon.id }).then(
            () => null,
            (cause: unknown) => cause
          )
        );

        expect(refused).toMatchObject({ message: "Account not found" });
        expect(yield* Effect.promise(() => connector.getChainId())).toBe(
          mainnet.id
        );
        expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
          address,
        ]);
        expect(
          yield* signWithConnector(connector, {
            address,
            network: "ethereum",
            tx: evmPayload,
          })
        ).toEqual({ broadcasted: true, signedTx: "0xledger-hash" });
      }).pipe(Effect.scoped)
  );

  it.live("opens a `js:` account link on the link's network", () =>
    Effect.gen(function* () {
      const { config } = yield* connectLedgerLive(
        [
          { address, currency: "ethereum" },
          { address: otherAddress, currency: "avalanche_c_chain" },
          { address: otherAddress, currency: "ethereum" },
        ],
        `accountId=js:2:ethereum:${otherAddress.toLowerCase()}:`
      );

      expect(getConnection(config)).toMatchObject({
        address: otherAddress,
        chainId: mainnet.id,
      });
    }).pipe(Effect.scoped)
  );

  it.live(
    "keeps the address across a switch when it has an account there",
    () =>
      Effect.gen(function* () {
        const { config } = yield* connectLedgerLive(
          [
            { address, currency: "ethereum" },
            { address: otherAddress, currency: "avalanche_c_chain" },
            { address: otherAddress, currency: "ethereum" },
          ],
          `accountId=js:2:avalanche_c_chain:${otherAddress}:`
        );

        yield* Effect.promise(() =>
          switchChain(config, { chainId: mainnet.id })
        );

        expect(getConnection(config)).toMatchObject({
          address: otherAddress,
          chainId: mainnet.id,
        });
      }).pipe(Effect.scoped)
  );
});
