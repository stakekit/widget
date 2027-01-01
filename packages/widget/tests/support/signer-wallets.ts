import type { Adapter as SolanaAdapter } from "@solana/wallet-adapter-base";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { StandardWalletAdapter } from "@solana/wallet-standard-wallet-adapter-base";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import type { CreateConnectorFn } from "@wagmi/core";
import bs58 from "bs58";
import { Effect, Queue, type Scope } from "effect";
import { mainnet } from "viem/chains";
import { vi } from "vitest";

import type { SKTransactionResult } from "../../src/domain/wallet/contract.ts";
import type { WalletNetwork } from "../../src/domain/wallet/network.ts";
import { getCardanoConnectors } from "../../src/services/wallet/internal/adapters/cardano/cardano-connector.ts";
import {
  cardano,
  solana,
  stellar,
  ton,
  tron,
} from "../../src/services/wallet/internal/adapters/configured-chains.ts";
import { createCosmosConnector } from "../../src/services/wallet/internal/adapters/cosmos/cosmos-connector.ts";
import {
  keplrExtension,
  makeExtensionWallet,
} from "../../src/services/wallet/internal/adapters/cosmos/extension-wallet.ts";
import { makeCosmosWalletConnectWallet } from "../../src/services/wallet/internal/adapters/cosmos/wallet-connect.ts";
import {
  createEvmWallets,
  injectedWallet,
} from "../../src/services/wallet/internal/adapters/evm/wallets.ts";
import { externalProviderConnector } from "../../src/services/wallet/internal/adapters/external-provider/index.ts";
import { ledgerLiveConnector } from "../../src/services/wallet/internal/adapters/ledger/ledger-connector.ts";
import { safeConnector } from "../../src/services/wallet/internal/adapters/safe/safe-connector.ts";
import { getSolanaConnectors } from "../../src/services/wallet/internal/adapters/solana/solana-connector.ts";
import { getStellarConnectors } from "../../src/services/wallet/internal/adapters/stellar/stellar-connector.ts";
import { substrateChainsMap } from "../../src/services/wallet/internal/adapters/substrate/chains.ts";
import { getSubstrateConnectors } from "../../src/services/wallet/internal/adapters/substrate/substrate-connector.ts";
import { getTonConnectors } from "../../src/services/wallet/internal/adapters/ton/ton-connector.ts";
import { getTronConnectors } from "../../src/services/wallet/internal/adapters/tron/tron-connector.ts";
import {
  makeDirectStellarWalletClient,
  makeWalletConnectStellarWalletClient,
  type StellarWalletClient,
  type StellarWalletId,
} from "../../src/services/wallet/internal/platform/stellar-wallets-kit-platform.ts";
import { makeSolanaMobileAdapter } from "../../src/services/wallet/internal/runtime/solana-mobile-adapter.ts";
import { WalletConnectSolanaAdapter } from "../../src/services/wallet/internal/runtime/solana-wallet-connect-adapter.ts";
import {
  type Chain,
  connectorsForWallets,
  type CreateWalletDescriptor,
  type WalletList,
} from "../../src/services/wallet/wallet-descriptors.ts";
import { WalletModal } from "../../src/services/wallet/wallet-modal.ts";
import {
  cardanoPayload,
  cosmosPayload,
  evmPayload,
  polkadotPayload,
  solanaPayerSeed,
  solanaPayload,
  stellarPayload,
  tonPayload,
  tronPayload,
} from "../fixtures/payloads.ts";
import { installMobileWallet } from "./mobile-wallet.ts";
import { runWalletEffect } from "./run-wallet-effect.ts";
import { makeFakeEvmProvider } from "./wallet-connect-evm-provider.ts";
import {
  makeFakeSignClient,
  makeTestWalletConnect,
  unusedWalletConnectProtocol,
  walletConnectSession,
} from "./wallet-connect.ts";
import { stubWalletModal } from "./wallet-modal.ts";
import {
  evmAccount,
  evmHash,
  type Listener,
  makeAnswer,
  makeEvents,
  safeApp,
  StillPageObserver,
  tonConnect,
  tronLedger,
} from "./wallet-sdk-fakes.ts";

/** A connector over a fake of its wallet, as the Wallet Signer contract drives it. */
export type SignerWallet = Readonly<{
  chain: Chain;
  /** The Wallet Controller's chain maps this family reads. */
  chainMaps: Record<string, unknown>;
  connector: CreateConnectorFn;
  network: WalletNetwork;
  payload: string;
  /** What signing `payload` answers. */
  signed: unknown;
  /** The wallet refuses the next requests with `cause`, as the SDK gives it. */
  decline: (cause: unknown) => void;
  /** How often the wallet was asked to sign; only where the row tests it. */
  requests?: () => number;
  /** The wallet refuses to connect with `cause`; only where the row tests it. */
  declineConnect?: (cause: unknown) => void;
  /** Leaves the wallet's connect prompt open until `approve`. */
  holdConnect?: () => {
    readonly asked: Promise<void>;
    readonly approve: () => void;
  };
  /** The user picks another account in the wallet; returns its address. */
  switchAccount: (() => string) | undefined;
  /** The user disconnects the site in the wallet. */
  disconnect: (() => void) | undefined;
  /** How many listeners the connector still has on the wallet. */
  listeners: () => number;
}>;

export type MakeSignerWallet = Effect.Effect<
  SignerWallet,
  never,
  Scope.Scope | WalletModal
>;

/** The page globals wallets inject into, replaced for each test. */
export const stubPage = Effect.acquireRelease(
  Effect.sync(() => {
    const page = Object.assign(new EventTarget(), {
      location: new URL("https://host.test/"),
      parent: {},
    });
    vi.stubGlobal("window", page);
    vi.stubGlobal(
      "document",
      Object.assign(new EventTarget(), { body: {}, readyState: "complete" })
    );
    vi.stubGlobal("MutationObserver", StillPageObserver);
    return page as typeof page & Record<string, unknown>;
  }),
  () => Effect.sync(() => vi.unstubAllGlobals())
);

const injectPage = (globals: Record<string, unknown>) =>
  Effect.sync(() => {
    Object.assign(window, globals);
  });

const walletOptions = { appName: "Yield", projectId: "test" };

/** The factory of the list's wallet `id`, or of its first wallet. */
const onlyConnector = (list: WalletList[number], id?: string) => {
  // As the Wallet Controller does, describes a wallet once to read its ID and
  // again to build its connector.
  const chosen: CreateWalletDescriptor | undefined = list.wallets.find(
    (create) => id === undefined || create(walletOptions).id === id
  );
  if (!chosen) throw new Error(`No wallet ${id ?? "in the list"}`);
  const [factory] = connectorsForWallets(
    [{ ...list, wallets: [chosen] }],
    walletOptions
  );
  if (!factory) throw new Error(`No connector for ${id ?? "the wallet"}`);
  return factory;
};

/** A wallet of `namespace` that approves what a connect proposes to it. */
const walletConnect = Effect.fn("signerWalletConnect")(function* ({
  accounts,
  methods,
  namespace,
  respond,
}: {
  readonly accounts: ReadonlyArray<string>;
  readonly methods: ReadonlyArray<string>;
  readonly namespace: string;
  readonly respond: () => unknown;
}) {
  const answer = makeAnswer();
  const topic = `${namespace}-topic`;
  const fixture = yield* makeTestWalletConnect(
    makeFakeSignClient({ request: () => answer.give(respond()) })
  );
  yield* Queue.take(fixture.modal.opened).pipe(
    Effect.andThen(
      Effect.sync(() => {
        const { optionalNamespaces, requiredNamespaces } =
          fixture.signClient.state.proposals.at(-1)!;
        fixture.signClient.approve(
          walletConnectSession({
            topic,
            namespace,
            accounts,
            methods,
            events: [
              ...(requiredNamespaces?.[namespace]?.events ?? []),
              ...(optionalNamespaces[namespace]?.events ?? []),
            ],
          })
        );
      })
    ),
    Effect.forkScoped
  );
  return {
    ...fixture,
    decline: answer.decline,
    requests: answer.requests,
    changeAccounts: (chainId: string, addresses: ReadonlyArray<string>) =>
      fixture.signClient.changeAccounts(topic, chainId, addresses),
    end: () => fixture.signClient.end(topic),
  };
});

const noListeners = () => 0;

// ---------------------------------------------------------------------------
// EVM
// ---------------------------------------------------------------------------

const evmOtherAccount = "0x2222222222222222222222222222222222222222";
const evmChainMaps = {
  evmConfig: {
    evmChains: [mainnet],
    evmChainsMap: { ethereum: { network: "ethereum", wagmiChain: mainnet } },
  },
};
const evmWallet = {
  chain: mainnet,
  chainMaps: evmChainMaps,
  network: "ethereum",
  payload: evmPayload,
  signed: { broadcasted: true, signedTx: evmHash },
} as const;

/** JSON-RPC's answer; viem tries `wallet_sendTransaction` after some errors. */
const methodNotFound = (method: string) =>
  Object.assign(new Error(`The method ${method} does not exist`), {
    code: -32_601,
  });

export const evmExtension: MakeSignerWallet = Effect.gen(function* () {
  const access = makeAnswer();
  const answer = makeAnswer();
  const events = makeEvents();
  const provider = {
    on: events.on,
    removeListener: events.off,
    request: async ({ method }: { readonly method: string }) => {
      switch (method) {
        case "eth_requestAccounts":
          return access.give([evmAccount]);
        case "eth_accounts":
          return [evmAccount];
        case "eth_chainId":
          return "0x1";
        case "eth_sendTransaction":
          return answer.give(evmHash);
        default:
          throw methodNotFound(method);
      }
    },
  };
  yield* injectPage({ ethereum: provider });
  return {
    ...evmWallet,
    connector: onlyConnector({
      groupName: "Ethereum",
      wallets: [injectedWallet],
    }),
    decline: answer.decline,
    requests: answer.requests,
    declineConnect: access.decline,
    holdConnect: access.hold,
    switchAccount: () => {
      events.emit("accountsChanged", [evmOtherAccount]);
      return evmOtherAccount;
    },
    disconnect: () => events.emit("accountsChanged", []),
    listeners: events.count,
  };
});

export const evmWalletConnect: MakeSignerWallet = Effect.sync(() => {
  const answer = makeAnswer();
  const approval = makeAnswer();
  const provider = makeFakeEvmProvider({
    accounts: [evmAccount],
    approve: () => approval.give(undefined),
  });
  const request = async ({ method }: { readonly method: string }) => {
    if (method === "eth_sendTransaction") return answer.give(evmHash);
    if (method === "eth_chainId") return "0x1";
    if (method === "wallet_switchEthereumChain") {
      provider.emit("chainChanged", "0x1");
      return null;
    }
    throw methodNotFound(method);
  };
  const wallets = createEvmWallets({
    walletConnectPresentation: {
      connect: ({ connection }) => connection.effect,
    },
    runWalletEffect,
    walletConnectProvider: async () => Object.assign(provider, { request }),
    walletModal: stubWalletModal(),
  });
  return {
    ...evmWallet,
    connector: onlyConnector({
      groupName: "Ethereum",
      wallets: [wallets.walletConnectWallet],
    }),
    decline: answer.decline,
    requests: answer.requests,
    declineConnect: approval.decline,
    holdConnect: approval.hold,
    switchAccount: () => {
      provider.emit("accountsChanged", [evmOtherAccount]);
      return evmOtherAccount;
    },
    disconnect: () => provider.emit("accountsChanged", []),
    listeners: () => provider.listeners().length,
  };
});

export const safeWallet: MakeSignerWallet = Effect.sync(() => {
  safeApp.reset();
  return {
    ...evmWallet,
    connector: onlyConnector(safeConnector()),
    decline: (cause) => safeApp.answer.decline(cause),
    switchAccount: undefined,
    disconnect: undefined,
    listeners: noListeners,
  };
});

/** Ledger Live's side of the Wallet API: answers over the page's messages. */
export const ledgerLive: MakeSignerWallet = Effect.gen(function* () {
  const answer = makeAnswer();
  let listeners = 0;
  const add = window.addEventListener.bind(window);
  const remove = window.removeEventListener.bind(window);
  const reply = async (method: string): Promise<unknown> => {
    switch (method) {
      case "currency.list":
        return {
          currencies: [
            {
              type: "CryptoCurrency",
              id: "ethereum",
              family: "ethereum",
              name: "Ethereum",
              ticker: "ETH",
              color: "#000",
              decimals: 18,
            },
          ],
        };
      case "account.list":
        return {
          rawAccounts: [
            {
              id: "ledger-account",
              name: "Ethereum 1",
              address: evmAccount,
              currency: "ethereum",
              balance: "1",
              spendableBalance: "1",
              blockHeight: 1,
              lastSyncDate: "2026-12-22T00:00:00.000Z",
            },
          ],
        };
      case "transaction.signAndBroadcast":
        return answer.give({ transactionHash: evmHash });
      default:
        throw new Error(`Unexpected ${method}`);
    }
  };
  yield* injectPage({
    addEventListener: (...args: Parameters<typeof add>) => {
      listeners += 1;
      add(...args);
    },
    removeEventListener: (...args: Parameters<typeof remove>) => {
      listeners -= 1;
      remove(...args);
    },
    top: {
      postMessage: (message: string) => {
        const { id, method } = JSON.parse(message) as {
          id: string;
          method: string;
        };
        const send = (response: object) =>
          window.dispatchEvent(
            new MessageEvent("message", {
              data: JSON.stringify({ jsonrpc: "2.0", id, ...response }),
            })
          );
        void reply(method).then(
          (result) => send({ result }),
          // As Ledger Live's Wallet API server sends a handler's error.
          (error: Error) =>
            send({
              error: {
                code: -32_000,
                message: "server error",
                data: {
                  code: "UNKNOWN_ERROR",
                  message: "something unexpected happened",
                  data: { name: error.name, message: error.message },
                },
              },
            })
        );
      },
    },
  });
  const list = yield* ledgerLiveConnector({
    enabledChainsMap: {
      cosmos: {},
      evm: evmChainMaps.evmConfig.evmChainsMap as never,
      misc: {},
      substrate: {},
    },
    isLedgerDappBrowser: true,
    queryParams: {} as never,
    runWalletEffect,
  });
  return {
    ...evmWallet,
    connector: onlyConnector(list),
    decline: answer.decline,
    requests: answer.requests,
    switchAccount: undefined,
    disconnect: undefined,
    listeners: () => listeners,
  };
});

/** What the contract declines the host's wallet with. */
export const hostCancellation = Symbol("cancelled");

/** The host's own wallet; External Provider synchronization follows its account. */
export const hostWallet: MakeSignerWallet = Effect.sync(() => {
  let result: SKTransactionResult = { type: "success", txHash: evmHash };
  return {
    ...evmWallet,
    connector: onlyConnector(
      externalProviderConnector(
        {
          current: {
            type: "generic",
            borrow: false,
            currentAddress: evmAccount,
            currentChain: 1,
            provider: {
              sendTransaction: async () => result,
              signMessage: async () => ({ type: "cancelled" }),
              switchChain: async () => undefined,
            },
          },
        },
        runWalletEffect
      )
    ),
    // A host returns its outcome; only its `cancelled` result is a decline.
    decline: (cause) => {
      result =
        cause === hostCancellation
          ? { type: "cancelled" }
          : { type: "error", error: String(cause) };
    },
    switchAccount: undefined,
    disconnect: undefined,
    listeners: noListeners,
  };
});

// ---------------------------------------------------------------------------
// Cardano
// ---------------------------------------------------------------------------

const cardanoWitnesses = `a1008182${`5820${"11".repeat(32)}`}${`5840${"aa".repeat(64)}`}`;

export const cardanoExtension: MakeSignerWallet = Effect.gen(function* () {
  const answer = makeAnswer();
  yield* injectPage({
    cardano: {
      eternl: {
        name: "Eternl",
        icon: "data:image/svg+xml,Eternl",
        apiVersion: "0.1.0",
        isEnabled: async () => true,
        enable: async () => ({
          // Mainnet enterprise address: header 0x61 and a key hash.
          getUsedAddresses: async () => [`61${"00".repeat(28)}`],
          signTx: () => answer.give(cardanoWitnesses),
        }),
      },
    },
  });
  return {
    chain: cardano,
    chainMaps: {
      miscConfig: {
        miscChainsMap: { cardano: { network: "cardano", wagmiChain: cardano } },
      },
    },
    connector: onlyConnector(
      getCardanoConnectors({ runWalletEffect }),
      "eternl"
    ),
    network: "cardano",
    payload: cardanoPayload,
    signed: {
      broadcasted: false,
      signedTx: cardanoPayload.replace(
        "a0f5d90103a0",
        `${cardanoWitnesses}f5d90103a0`
      ),
    },
    decline: answer.decline,
    requests: answer.requests,
    switchAccount: undefined,
    disconnect: undefined,
    listeners: noListeners,
  };
});

// ---------------------------------------------------------------------------
// Cosmos
// ---------------------------------------------------------------------------

const cosmosChain = {
  id: "cosmoshub-4" as unknown as number,
  name: "Cosmos Hub",
  nativeCurrency: { name: "Atom", symbol: "ATOM", decimals: 6 },
  rpcUrls: { default: { http: [""] } },
} satisfies Chain;
const cosmosAddress = "cosmos12z0hpqxj3txaf85zlla7zqffp7n9sl8w426cmd";
const cosmosOtherAddress = "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu";
const cosmosChainsMap = {
  cosmos: {
    type: "cosmos",
    network: "cosmos",
    wagmiChain: cosmosChain,
    chain: {
      chainId: "cosmoshub-4",
      chainName: "cosmoshub",
      pickerName: "Cosmos",
      rpcUrls: [],
    },
  },
} as const;
// `TxRaw` starts with `SignDoc`'s body and auth info, 269 bytes here.
const cosmosDocBytes = Buffer.from(cosmosPayload, "hex");
const cosmosBody = cosmosDocBytes.subarray(3, 164);
const cosmosAuthInfo = cosmosDocBytes.subarray(166, 269);
const cosmosSignature = Buffer.alloc(64, 7).toString("base64");
const cosmosWallet = {
  chain: cosmosChain,
  chainMaps: { cosmosConfig: { cosmosChainsMap } },
  network: "cosmos",
  payload: cosmosPayload,
  signed: {
    broadcasted: false,
    signedTx: `${cosmosPayload.slice(0, 538)}1a40${"07".repeat(64)}`,
  },
} as const;
const cosmosConnector = (
  wallet: Parameters<typeof createCosmosConnector>[0]["wallet"]
) =>
  onlyConnector({
    groupName: "Cosmos",
    wallets: [
      () =>
        createCosmosConnector({
          wallet,
          cosmosChainsMap,
          cosmosWagmiChains: [cosmosChain],
          persistPublicKey: async () => {},
          runWalletEffect,
        }),
    ],
  });

export const cosmosExtension: MakeSignerWallet = Effect.gen(function* () {
  const answer = makeAnswer();
  const access = makeAnswer();
  let address = cosmosAddress;
  let listeners = 0;
  const page = window;
  const add = page.addEventListener.bind(page);
  const remove = page.removeEventListener.bind(page);
  yield* injectPage({
    addEventListener: (event: string, listener: EventListener) => {
      listeners += 1;
      add(event, listener);
    },
    removeEventListener: (event: string, listener: EventListener) => {
      listeners -= 1;
      remove(event, listener);
    },
    keplr: {
      enable: () => access.give(undefined),
      experimentalSuggestChain: async () => undefined,
      getKey: async () => ({
        bech32Address: address,
        pubKey: new Uint8Array(33).fill(2),
      }),
      signDirect: () =>
        answer.give({
          signed: { bodyBytes: cosmosBody, authInfoBytes: cosmosAuthInfo },
          signature: { signature: cosmosSignature },
        }),
    },
  });
  return {
    ...cosmosWallet,
    connector: cosmosConnector(
      makeExtensionWallet(keplrExtension, {
        chainInfos: {},
        runWalletEffect,
      })
    ),
    decline: answer.decline,
    requests: answer.requests,
    declineConnect: access.decline,
    holdConnect: access.hold,
    switchAccount: () => {
      address = cosmosOtherAddress;
      page.dispatchEvent(new Event("keplr_keystorechange"));
      return address;
    },
    disconnect: undefined,
    listeners: () => listeners,
  };
});

export const cosmosWalletConnect: MakeSignerWallet = Effect.gen(function* () {
  const fixture = yield* walletConnect({
    namespace: "cosmos",
    accounts: [`cosmos:cosmoshub-4:${cosmosAddress}`],
    methods: ["cosmos_getAccounts", "cosmos_signDirect", "cosmos_signAmino"],
    respond: () => ({
      signed: {
        chainId: "cosmoshub-4",
        bodyBytes: cosmosBody.toString("base64"),
        authInfoBytes: cosmosAuthInfo.toString("base64"),
        accountNumber: "1234567",
      },
      signature: {
        pub_key: { type: "tendermint/PubKeySecp256k1", value: "" },
        signature: cosmosSignature,
      },
    }),
  });
  // Connecting asks for the account's public key first.
  const sign = fixture.signClient.state.respond;
  fixture.signClient.state.respond = async (input) =>
    input.request.method === "cosmos_getAccounts"
      ? [
          {
            address: cosmosAddress,
            algo: "secp256k1",
            pubkey: Buffer.alloc(33, 2).toString("base64"),
          },
        ]
      : sign(input);
  return {
    ...cosmosWallet,
    connector: cosmosConnector(
      makeCosmosWalletConnectWallet({
        iconUrl: "",
        runWalletEffect,
        walletConnectProtocol: fixture.protocol,
      })
    ),
    decline: fixture.decline,
    requests: fixture.requests,
    switchAccount: () => {
      fixture.changeAccounts("cosmos:cosmoshub-4", [cosmosOtherAddress]);
      return cosmosOtherAddress;
    },
    disconnect: fixture.end,
    listeners: noListeners,
  };
});

// ---------------------------------------------------------------------------
// Solana
// ---------------------------------------------------------------------------

const solanaPayer = Keypair.fromSeed(solanaPayerSeed);
const solanaAddress = solanaPayer.publicKey.toBase58();
const solanaOtherAddress = Keypair.fromSeed(
  new Uint8Array(32).fill(2)
).publicKey.toBase58();
const solanaSignatureBytes = new Uint8Array(64).fill(7);
const solanaMainnet = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
// The Wallet Standard's feature names.
const signAndSendFeature = "solana:signAndSendTransaction";
const signFeature = "solana:signTransaction";
const solanaWallet = {
  chain: solana,
  chainMaps: {
    miscConfig: {
      miscChainsMap: { solana: { network: "solana", wagmiChain: solana } },
    },
  },
  network: "solana",
  payload: solanaPayload,
  signed: { broadcasted: true, signedTx: bs58.encode(solanaSignatureBytes) },
} as const;
// The payload has one empty 64-byte signature, after its count.
const solanaUnsignedBytes = Buffer.from(solanaPayload, "hex");
const solanaSignedBytes = Buffer.concat([
  solanaUnsignedBytes.subarray(0, 1),
  solanaSignatureBytes,
  solanaUnsignedBytes.subarray(65),
]);
/** What a wallet that only signs leaves for the API to broadcast. */
const solanaSignedOnly = {
  broadcasted: false,
  signedTx: solanaSignedBytes.toString("base64"),
} as const;
const solanaConnection = new Connection("https://api.mainnet-beta.solana.com");
const solanaConnector = (
  adapter: SolanaAdapter,
  source: "fallback" | "standard",
  // Only the Mobile Wallet Adapter shows dialogs of its own.
  walletModal = stubWalletModal()
) =>
  onlyConnector(
    getSolanaConnectors({
      wallets: [
        {
          adapter,
          isPresent: () => true,
          readyState: adapter.readyState,
          source,
        },
      ],
      connection: solanaConnection,
      runWalletEffect,
      walletCatalogue: "default",
      walletModal,
    })
  );

/** A Wallet Standard extension, over the SDK's own adapter. */
export const solanaStandardWallet = ({
  broadcasts,
  accountBroadcasts = broadcasts,
}: {
  readonly broadcasts: boolean;
  /** Whether the wallet also sends for the connected account. */
  readonly accountBroadcasts?: boolean;
}): MakeSignerWallet =>
  Effect.gen(function* () {
    const answer = makeAnswer();
    const access = makeAnswer();
    const events = makeEvents();
    const account = (address: string) => ({
      address,
      publicKey: new PublicKey(address).toBytes(),
      chains: ["solana:mainnet"],
      features: [
        ...(accountBroadcasts ? [signAndSendFeature] : []),
        signFeature,
      ],
    });
    let accounts = [account(solanaAddress)];
    const wallet = {
      version: "1.0.0",
      name: "Solflare",
      icon: "data:image/svg+xml;base64,AA==",
      chains: ["solana:mainnet"],
      get accounts() {
        return accounts;
      },
      features: {
        "standard:connect": {
          version: "1.0.0",
          connect: () => access.give({ accounts }),
        },
        "standard:events": {
          version: "1.0.0",
          on: (event: string, listener: Listener) => {
            events.on(event, listener);
            return () => events.off(event, listener);
          },
        },
        ...(broadcasts && {
          [signAndSendFeature]: {
            version: "1.0.0",
            supportedTransactionVersions: ["legacy", 0],
            signAndSendTransaction: () =>
              answer.give([{ signature: solanaSignatureBytes }]),
          },
        }),
        [signFeature]: {
          version: "1.0.0",
          supportedTransactionVersions: ["legacy", 0],
          signTransaction: () =>
            answer.give([
              { signedTransaction: new Uint8Array(solanaSignedBytes) },
            ]),
        },
      },
    };
    const adapter = yield* Effect.acquireRelease(
      Effect.sync(() => new StandardWalletAdapter({ wallet: wallet as never })),
      (made) => Effect.sync(() => made.destroy())
    );
    const share = (next: ReadonlyArray<string>) => {
      accounts = next.map(account);
      events.emit("change", { accounts });
    };
    return {
      ...solanaWallet,
      ...(accountBroadcasts ? {} : { signed: solanaSignedOnly }),
      connector: solanaConnector(adapter, "standard"),
      decline: answer.decline,
      requests: answer.requests,
      declineConnect: (cause) => {
        // The adapter asks only a wallet that shares no account yet.
        accounts = [];
        access.decline(cause);
      },
      holdConnect: () => {
        accounts = [];
        return access.hold();
      },
      switchAccount: () => {
        share([solanaOtherAddress]);
        return solanaOtherAddress;
      },
      disconnect: () => share([]),
      listeners: () =>
        adapter.listenerCount("connect") + adapter.listenerCount("disconnect"),
    };
  });

/** Phantom's injected provider, over the SDK's own adapter. */
export const makePhantom = Effect.gen(function* () {
  const answer = makeAnswer();
  const events = makeEvents();
  const provider = {
    isPhantom: true,
    isConnected: false,
    publicKey: new PublicKey(solanaAddress),
    connect: async () => {
      provider.isConnected = true;
    },
    disconnect: async () => {
      provider.isConnected = false;
      events.emit("disconnect");
    },
    on: events.on,
    off: events.off,
    signAndSendTransaction: () =>
      answer.give({ signature: bs58.encode(solanaSignatureBytes) }),
  };
  yield* injectPage({
    isPhantomInstalled: true,
    phantom: { solana: provider },
  });
  const adapter = new PhantomWalletAdapter();
  return {
    events,
    wallet: {
      ...solanaWallet,
      connector: solanaConnector(adapter, "fallback"),
      decline: answer.decline,
      requests: answer.requests,
      switchAccount: () => {
        provider.publicKey = new PublicKey(solanaOtherAddress);
        events.emit("accountChanged", provider.publicKey);
        return solanaOtherAddress;
      },
      disconnect: () => events.emit("disconnect"),
      listeners: () =>
        adapter.listenerCount("connect") + adapter.listenerCount("disconnect"),
    } satisfies SignerWallet,
  };
});

export const phantomWallet: MakeSignerWallet = Effect.map(
  makePhantom,
  ({ wallet }) => wallet
);

/** A wallet app on Android, over the SDK's own adapter and protocol. */
export const makeSolanaMobile = Effect.map(WalletModal, (walletModal) => {
  const app = installMobileWallet({
    account: solanaPayer.publicKey.toBytes(),
    signature: solanaSignatureBytes,
  });
  const adapter = makeSolanaMobileAdapter({
    appIdentityUri: "https://host.test",
    cluster: "mainnet-beta",
    runWalletEffect,
  });
  return {
    app,
    wallet: {
      ...solanaWallet,
      connector: solanaConnector(adapter, "fallback", walletModal),
      decline: app.answer.decline,
      requests: app.answer.requests,
      declineConnect: app.access.decline,
      holdConnect: app.access.hold,
      switchAccount: undefined,
      disconnect: app.revoke,
      listeners: () =>
        adapter.listenerCount("connect") + adapter.listenerCount("disconnect"),
    } satisfies SignerWallet,
  };
});

export const solanaMobileWallet: MakeSignerWallet = Effect.map(
  makeSolanaMobile,
  ({ wallet }) => wallet
);

export const solanaWalletConnect: MakeSignerWallet = Effect.gen(function* () {
  const fixture = yield* walletConnect({
    namespace: "solana",
    accounts: [`${solanaMainnet}:${solanaAddress}`],
    methods: ["solana_signTransaction", "solana_signMessage"],
    respond: () => ({ signature: bs58.encode(solanaSignatureBytes) }),
  });
  const adapter = yield* Effect.acquireRelease(
    Effect.sync(
      () =>
        new WalletConnectSolanaAdapter({
          network: "mainnet-beta" as never,
          walletConnectProtocol: fixture.protocol,
          runWalletEffect,
        })
    ),
    (made) => Effect.sync(() => made.destroy())
  );
  return {
    ...solanaWallet,
    signed: solanaSignedOnly,
    connector: solanaConnector(adapter, "fallback"),
    decline: fixture.decline,
    requests: fixture.requests,
    switchAccount: () => {
      fixture.changeAccounts(solanaMainnet, [solanaOtherAddress]);
      return solanaOtherAddress;
    },
    disconnect: fixture.end,
    listeners: () =>
      adapter.listenerCount("connect") + adapter.listenerCount("disconnect"),
  };
});

// ---------------------------------------------------------------------------
// Tron
// ---------------------------------------------------------------------------

const tronAddress = "TVMwGfdDz58VvM7yTzGMWWSHsmofSxa9jH";
const tronOtherAddress = "TJRabPrwbZy45sbavfcjinPJC18kjpRTv8";
const tronUnsigned = JSON.parse(tronPayload) as Record<string, unknown>;
const tronSigned = {
  raw_data: tronUnsigned.raw_data,
  raw_data_hex: tronUnsigned.raw_data_hex,
  txID: tronUnsigned.txID,
  visible: tronUnsigned.visible,
  signature: ["07".repeat(65)],
};
const tronWallet = {
  chain: tron,
  chainMaps: {
    miscConfig: {
      miscChainsMap: { tron: { network: "tron", wagmiChain: tron } },
    },
  },
  network: "tron",
  payload: tronPayload,
  signed: { broadcasted: false, signedTx: JSON.stringify(tronSigned) },
} as const;
const tronWallets = ["tronLink", "tronWc", "tronBg", "tronLedger"] as const;
const tronConnector = (
  id: (typeof tronWallets)[number],
  {
    protocol = unusedWalletConnectProtocol,
    // Only the Ledger SDK shows dialogs of its own.
    walletModal = stubWalletModal(),
  } = {}
) => {
  const list = getTronConnectors({
    runWalletEffect,
    walletConnectProtocol: protocol,
    walletModal,
  });
  return onlyConnector(
    { ...list, wallets: list.wallets.slice(tronWallets.indexOf(id)) },
    id
  );
};

/** TronLink's TIP-1193 provider, announced as TIP-6963 asks once `found`. */
export const tronLinkFound = (found: Promise<void>): MakeSignerWallet =>
  Effect.gen(function* () {
    const answer = makeAnswer();
    const access = makeAnswer();
    const events = makeEvents();
    const tronWeb = {
      defaultAddress: { base58: tronAddress as string | false },
      trx: { sign: () => answer.give(tronSigned) },
    };
    const provider = {
      isTronLink: true,
      tronWeb,
      request: async () => {
        await access.give(undefined);
        return [tronWeb.defaultAddress.base58];
      },
      on: events.on,
      removeListener: events.off,
    };
    yield* injectPage({ tron: provider });
    const page = window;
    page.addEventListener("TIP6963:requestProvider", () => {
      void found.then(() => {
        page.dispatchEvent(
          Object.assign(new Event("TIP6963:announceProvider"), {
            detail: { info: { name: "TronLink" }, provider },
          })
        );
      });
    });
    const select = (address: string | false) => {
      tronWeb.defaultAddress.base58 = address;
      events.emit("accountsChanged", address ? [address] : []);
    };
    return {
      ...tronWallet,
      connector: tronConnector("tronLink"),
      decline: answer.decline,
      requests: answer.requests,
      declineConnect: (cause) => {
        // The adapter asks only for an account TronLink does not share yet.
        select(false);
        access.decline(cause);
      },
      holdConnect: () => {
        select(false);
        const { approve, asked } = access.hold();
        return {
          asked,
          approve: () => {
            tronWeb.defaultAddress.base58 = tronAddress;
            approve();
          },
        };
      },
      switchAccount: () => {
        select(tronOtherAddress);
        return tronOtherAddress;
      },
      // Locking TronLink or removing the site.
      disconnect: () => select(false),
      listeners: events.count,
    };
  });
export const tronLink = tronLinkFound(Promise.resolve());

export const tronBitget: MakeSignerWallet = Effect.gen(function* () {
  const answer = makeAnswer();
  const tronWeb = {
    defaultAddress: { base58: tronAddress },
    trx: { sign: () => answer.give(tronSigned) },
  };
  const tronLinkProvider = {
    ready: true,
    request: async () => ({ code: 200 }),
  };
  yield* injectPage({
    isBitKeep: true,
    tronLink: tronLinkProvider,
    bitkeep: { tronLink: tronLinkProvider, tronWeb },
  });
  return {
    ...tronWallet,
    connector: tronConnector("tronBg"),
    decline: answer.decline,
    requests: answer.requests,
    switchAccount: undefined,
    disconnect: undefined,
    listeners: noListeners,
  };
});

/** Ledger's Tron app, over the SDK's own adapter. */
export const tronLedgerWallet: MakeSignerWallet = Effect.map(
  WalletModal,
  (walletModal) => {
    vi.stubGlobal("navigator", { hid: {} });
    tronLedger.reset(tronAddress);
    return {
      ...tronWallet,
      connector: tronConnector("tronLedger", { walletModal }),
      decline: tronLedger.answer.decline,
      requests: tronLedger.answer.requests,
      declineConnect: tronLedger.access.decline,
      holdConnect: tronLedger.access.hold,
      switchAccount: undefined,
      disconnect: undefined,
      listeners: noListeners,
    };
  }
);

export const tronWalletConnect: MakeSignerWallet = Effect.gen(function* () {
  const fixture = yield* walletConnect({
    namespace: "tron",
    accounts: [`tron:0x2b6653dc:${tronAddress}`],
    methods: ["tron_signTransaction", "tron_signMessage"],
    respond: () => ({ result: tronSigned }),
  });
  return {
    ...tronWallet,
    connector: tronConnector("tronWc", { protocol: fixture.protocol }),
    decline: fixture.decline,
    requests: fixture.requests,
    switchAccount: () => {
      fixture.changeAccounts("tron:0x2b6653dc", [tronOtherAddress]);
      return tronOtherAddress;
    },
    disconnect: fixture.end,
    listeners: noListeners,
  };
});

// ---------------------------------------------------------------------------
// Substrate
// ---------------------------------------------------------------------------

const alice = "15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5";
const bob = "14E5nqKAp3oAJcmzgZhUD2RcptBeUBScxKHgJKU4HPNcKVf3";
const substrateWallet = {
  chain: substrateChainsMap.polkadot.wagmiChain,
  chainMaps: {
    substrateConfig: {
      substrateChainsMap: { polkadot: substrateChainsMap.polkadot },
    },
  },
  network: "polkadot",
  payload: polkadotPayload,
  signed: { broadcasted: false, signedTx: "0x5102840007" },
} as const;
const substrateAnswer = {
  id: 1,
  signature: "0x07",
  signedTransaction: "0x5102840007",
};
const substrateConnectors = (protocol = unusedWalletConnectProtocol) =>
  getSubstrateConnectors({
    chains: [substrateChainsMap.polkadot],
    runWalletEffect,
    walletConnectProtocol: protocol,
  });

const substrateExtension = (id: "talisman" | "subwallet-js") =>
  Effect.gen(function* () {
    const answer = makeAnswer();
    const access = makeAnswer();
    const events = makeEvents();
    const shared = (addresses: ReadonlyArray<string>) =>
      addresses.map((address) => ({ address, name: "Account" }));
    yield* injectPage({
      injectedWeb3: {
        [id]: {
          version: "1.0.0",
          enable: () =>
            access.give({
              accounts: {
                get: async () => shared([alice, bob]),
                subscribe: (listener: Listener) => {
                  events.on("accounts", listener);
                  return () => events.off("accounts", listener);
                },
              },
              signer: { signPayload: () => answer.give(substrateAnswer) },
            }),
        },
      },
    });
    return {
      ...substrateWallet,
      connector: onlyConnector(yield* substrateConnectors(), id),
      decline: answer.decline,
      requests: answer.requests,
      declineConnect: access.decline,
      holdConnect: access.hold,
      switchAccount: () => {
        events.emit("accounts", shared([bob]));
        return bob;
      },
      disconnect: () => events.emit("accounts", []),
      listeners: events.count,
    } satisfies SignerWallet;
  });
export const talismanWallet: MakeSignerWallet = substrateExtension("talisman");
export const subWallet: MakeSignerWallet = substrateExtension("subwallet-js");

export const substrateWalletConnect: MakeSignerWallet = Effect.gen(
  function* () {
    const { genesisHash } = substrateChainsMap.polkadot;
    const chainId = `polkadot:${genesisHash.slice(2, 34)}`;
    const fixture = yield* walletConnect({
      namespace: "polkadot",
      accounts: [`${chainId}:${alice}`],
      methods: ["polkadot_signTransaction", "polkadot_signMessage"],
      respond: () => substrateAnswer,
    });
    return {
      ...substrateWallet,
      connector: onlyConnector(
        yield* substrateConnectors(fixture.protocol),
        "walletconnect"
      ),
      decline: fixture.decline,
      requests: fixture.requests,
      switchAccount: () => {
        fixture.changeAccounts(chainId, [bob]);
        return bob;
      },
      disconnect: fixture.end,
      listeners: noListeners,
    };
  }
);

// ---------------------------------------------------------------------------
// Stellar
// ---------------------------------------------------------------------------

const stellarAddress =
  "GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6";
const stellarOtherAddress =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const stellarSignedXdr = `${stellarPayload.slice(0, -8)}AAAAAQ==`;
const stellarWallet = {
  chain: stellar,
  chainMaps: {
    miscConfig: {
      miscChainsMap: { stellar: { network: "stellar", wagmiChain: stellar } },
    },
  },
  network: "stellar",
  payload: stellarPayload,
  signed: { broadcasted: false, signedTx: stellarSignedXdr },
} as const;
const stellarConnector = (client: StellarWalletClient) =>
  onlyConnector(getStellarConnectors({ clients: [client], runWalletEffect }));

export const stellarExtension = (
  id: Exclude<StellarWalletId, "stellar-wallet-connect">
): MakeSignerWallet =>
  Effect.sync(() => {
    const answer = makeAnswer();
    return {
      ...stellarWallet,
      connector: stellarConnector(
        makeDirectStellarWalletClient({
          id,
          module: {
            getAddress: async () => ({ address: stellarAddress }),
            getNetwork: async () => ({
              network: "PUBLIC",
              networkPassphrase:
                "Public Global Stellar Network ; September 2015",
            }),
            isAvailable: async () => true,
            productIcon: "https://example.com/icon.png",
            productId: id,
            productName: id,
            signTransaction: () =>
              answer.give({ signedTxXdr: stellarSignedXdr }),
          },
          validateMainnet: id === "freighter",
        })
      ),
      decline: answer.decline,
      requests: answer.requests,
      switchAccount: undefined,
      disconnect: undefined,
      listeners: noListeners,
    };
  });

export const stellarWalletConnect: MakeSignerWallet = Effect.gen(function* () {
  const fixture = yield* walletConnect({
    namespace: "stellar",
    accounts: [`stellar:pubnet:${stellarAddress}`],
    methods: ["stellar_signXDR"],
    respond: () => ({ signedXDR: stellarSignedXdr }),
  });
  const client = yield* makeWalletConnectStellarWalletClient(fixture.protocol);
  return {
    ...stellarWallet,
    connector: stellarConnector(client),
    decline: fixture.decline,
    requests: fixture.requests,
    switchAccount: () => {
      fixture.changeAccounts("stellar:pubnet", [stellarOtherAddress]);
      return stellarOtherAddress;
    },
    disconnect: fixture.end,
    listeners: noListeners,
  };
});

// ---------------------------------------------------------------------------
// TON
// ---------------------------------------------------------------------------

export const tonWallet: MakeSignerWallet = Effect.gen(function* () {
  tonConnect.reset();
  return {
    chain: ton,
    chainMaps: {
      miscConfig: {
        miscChainsMap: { ton: { network: "ton", wagmiChain: ton } },
      },
    },
    connector: onlyConnector(
      getTonConnectors({
        runWalletEffect,
        tonConnectManifestUrl: undefined,
        walletModal: yield* WalletModal,
      })
    ),
    network: "ton",
    payload: tonPayload,
    signed: {
      broadcasted: true,
      // The hash of the empty cell the wallet answers with.
      signedTx:
        "96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7",
    },
    decline: (cause: unknown) => tonConnect.answer.decline(cause),
    switchAccount: undefined,
    disconnect: () => tonConnect.status.emit("status", null),
    listeners: () => tonConnect.status.count(),
  };
});
