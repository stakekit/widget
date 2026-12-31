/**
 * What every Wallet Signer promises, run against each connector over a fake of
 * its wallet: it signs the Yield API's payload, reads its wallet's own decline
 * as a Cancelled Wallet Request, reports the wallet's account change and
 * disconnect to Wallet State, and releases its listeners with the Widget
 * Instance.
 */
import { describe, expect, it } from "@effect/vitest";
import {
  BadRequestError,
  MethodNotSupportedError,
  UnknownAppError,
  UnknownError,
  UserRejectsError,
  WalletTransportError,
} from "@tonconnect/ui";
import {
  type Config,
  type Connector,
  createStorage,
  noopStorage,
} from "@wagmi/core";
import {
  getConnection,
  getConnectors,
  watchConnection,
} from "@wagmi/core/actions";
import {
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Queue,
  Scope,
  Stream,
} from "effect";
import { vi } from "vitest";

import type { WalletScopeOwner } from "../../../src/domain/wallet/wallet-scope.ts";
import { acquireWagmiConfig } from "../../../src/services/wallet/internal/platform/scoped-wagmi-config.ts";
import {
  ownWagmiConnections,
  WagmiOperations,
} from "../../../src/services/wallet/internal/platform/wagmi-operations.ts";
import type {
  WagmiCoreObservation,
  WagmiPlatformService,
} from "../../../src/services/wallet/internal/platform/wagmi-platform.ts";
import { routeWalletTransaction } from "../../../src/services/wallet/internal/runtime/router.ts";
import { makeWagmiActions } from "../../../src/services/wallet/internal/runtime/wagmi-actions.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { WalletService } from "../../../src/services/wallet/wallet-service.ts";
import type {
  WalletCoreState,
  WalletState,
} from "../../../src/services/wallet/wallet-state.ts";
import type { YieldTransactionMeta } from "../../../src/services/wallet/wallet-transactions.ts";
import * as wallets from "../../support/signer-wallets.ts";
import { makeWalletServiceLayer } from "../../support/wallet-service-layer.ts";
import { makeWalletTestController } from "./wallet-test-controller.ts";

vi.mock("@safe-global/safe-apps-sdk", async (original) => ({
  ...(await original<object>()),
  default: (await import("../../support/wallet-sdk-fakes.ts")).FakeSafeAppsSdk,
}));

vi.mock("@tonconnect/ui", async (original) => ({
  ...(await original<object>()),
  TonConnect: (await import("../../support/wallet-sdk-fakes.ts"))
    .FakeTonConnect,
  TonConnectUI: (await import("../../support/wallet-sdk-fakes.ts"))
    .FakeTonConnectUi,
}));

vi.mock("@tronweb3/tronwallet-adapter-ledger", async (original) => {
  const sdk =
    await original<typeof import("@tronweb3/tronwallet-adapter-ledger")>();
  const { FakeTronLedgerWallet } =
    await import("../../support/wallet-sdk-fakes.ts");
  return {
    ...sdk,
    LedgerAdapter: class extends sdk.LedgerAdapter {
      constructor() {
        super();
        Object.assign(this, { _wallet: new FakeTronLedgerWallet() });
      }
    },
  };
});

/** Publishes the config's connection as the Wallet Runtime observes it. */
const observeCore = (config: Config): WagmiCoreObservation => {
  const current = Effect.sync((): WalletCoreState => ({
    connection: getConnection(config),
    connectors: getConnectors(config),
  }));
  return {
    current,
    states: Stream.callback<WalletCoreState>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() =>
          watchConnection(config, {
            onChange: (connection) => {
              Queue.offerUnsafe(queue, {
                connection,
                connectors: getConnectors(config),
              });
            },
          })
        ),
        (unsubscribe) => Effect.sync(unsubscribe)
      )
    ),
  };
};

const wagmiPlatform = (
  wallet: wallets.SignerWallet,
  built: (config: Config) => void
): WagmiPlatformService => ({
  buildConfig: () =>
    Effect.gen(function* () {
      const wagmiConfig = yield* acquireWagmiConfig({
        chains: [wallet.chain],
        connectors: [wallet.connector],
        storage: createStorage({ storage: noopStorage }),
      }).pipe(Effect.orDie);
      yield* Effect.acquireRelease(
        Effect.sync(() => ownWagmiConnections(wagmiConfig)),
        (release) => Effect.sync(release)
      );
      const actions = yield* makeWagmiActions.pipe(
        Effect.provide(WagmiOperations.layer)
      );
      built(wagmiConfig);
      return makeWalletTestController({
        ...wallet.chainMaps,
        actions: actions({ config: wagmiConfig }),
        wagmiConfig,
      });
    }),
  initialize: () => Effect.succeed(Effect.void),
  observeCore: (controller) =>
    Effect.succeed(observeCore(controller.wagmiConfig)),
});

/** The mounted Wallet Runtime offering `make`'s wallet. */
const mounted = Effect.fn("mountedSignerWallet")(function* (
  make: wallets.MakeSignerWallet
) {
  yield* wallets.stubPage;
  const modal = yield* Layer.build(WalletModal.layer);
  const wallet = yield* make.pipe(Effect.provide(modal));
  const instance = yield* Scope.fork(yield* Effect.scope);
  let config: Config | undefined;
  const context = yield* Layer.buildWithScope(
    makeWalletServiceLayer({
      enabledNetworks: Effect.succeed(new Set([wallet.network])),
      href: "https://widget.test/",
      modal: Layer.succeedContext(modal),
      wagmi: wagmiPlatform(wallet, (made) => {
        config = made;
      }),
    }),
    instance
  );
  const service = yield* WalletService.pipe(Effect.provide(context));
  const connector = config?.connectors[0];
  if (!config || !connector) return yield* Effect.die("No connector was built");

  return {
    ...wallet,
    config,
    connector: connector as Connector,
    service,
    /** Ends the Widget Instance. */
    unmount: Scope.close(instance, Exit.void),
  };
});

/** The mounted Wallet Runtime with `make`'s wallet connected. */
const connected = Effect.fn("connectedSignerWallet")(function* (
  make: wallets.MakeSignerWallet
) {
  const { config, service, ...wallet } = yield* mounted(make);
  const { connector } = wallet;

  const connection = (
    matches: (connection: WalletState["connection"]) => boolean
  ) =>
    service.states.pipe(
      Stream.map((state) => state.connection),
      Stream.filter(matches),
      Stream.runHead,
      Effect.map(Option.getOrThrow),
      Effect.timeout("2 seconds")
    );
  const operations = yield* WagmiOperations.pipe(
    Effect.provide(WagmiOperations.layer)
  );
  const connect = operations
    .connect(config, { connector })
    .pipe(Effect.andThen(connection(({ status }) => status === "connected")));
  const { address } = yield* connect;
  if (address === null) return yield* Effect.die("Connected with no address");

  const actions = yield* makeWagmiActions.pipe(
    Effect.provide(WagmiOperations.layer)
  );
  const command = {
    execution: Symbol("Execution"),
    family: "yield" as const,
    ledgerHwAppId: null,
    network: wallet.network,
    tx: wallet.payload,
    txMeta: { txId: "transaction" } as unknown as YieldTransactionMeta,
  };

  return {
    ...wallet,
    actions: actions({ config }),
    config,
    address,
    command,
    state: service.state,
    connection,
    reconnect: connect,
    sign: (owner: WalletScopeOwner = { address, network: wallet.network }) =>
      service.signTransaction({ ...command, expectedOwner: owner }),
  };
});

type ContractRow = Readonly<{
  wallet: Parameters<typeof connected>[0];
  /** How the wallet itself words a decline, by where that was read. */
  declines: Readonly<Record<string, unknown>>;
  /** How it ends a connect the user declined or dismissed. */
  connectDeclines?: Readonly<Record<string, unknown>>;
  /** It sends by itself, so another error can follow a send. */
  mayHaveSent?: true;
  /** Its errors from before a send, after which it can be asked again. */
  notSent?: Readonly<Record<string, unknown>>;
  /** Its errors that can follow a send, although they read like a refusal. */
  unclear?: Readonly<Record<string, unknown>>;
  /** Its failures worded much like a decline. */
  failures?: Readonly<Record<string, unknown>>;
  /** Why the wallet reports no account change. */
  noAccountChange?: string;
  /** Why the wallet reports no disconnect. */
  noDisconnect?: string;
}>;

/** What wallets send for a decline without the code that names one. */
const wordedDeclines = {
  "only the words `User rejected`": {
    code: -32_000,
    message: "User rejected the request",
  },
  "only the words `User denied`": new Error(
    "User denied transaction signature."
  ),
  "only the words `User rejects`": new Error("User rejects the request"),
  "only the words `Request rejected`": new Error("Request rejected"),
};

const walletConnectDeclines = {
  ...wordedDeclines,
  "WalletConnect's refused methods": {
    code: 5002,
    message: "User rejected methods.",
  },
  "WalletConnect's rejection": { code: 5000, message: "User rejected." },
  "the EIP-1193 rejection": { code: 4001, message: "User rejected" },
};

/** `@ledgerhq/errors`' TransportStatusError for the device's refusal. */
const ledgerRefusal = Object.assign(
  new Error(
    "Ledger device: Condition of use not satisfied (denied by the user?) (0x6985)"
  ),
  { name: "TransportStatusError", statusCode: 0x69_85 }
);

const rows: Readonly<Record<string, ContractRow>> = {
  "an EVM extension": {
    wallet: wallets.evmExtension,
    mayHaveSent: true,
    declines: {
      "EIP-1193": { code: 4001, message: "User denied transaction signature." },
      ...wordedDeclines,
    },
    connectDeclines: {
      "EIP-1193": { code: 4001, message: "User rejected the request." },
      ...wordedDeclines,
    },
  },
  "EVM WalletConnect": {
    wallet: wallets.evmWalletConnect,
    mayHaveSent: true,
    declines: walletConnectDeclines,
    connectDeclines: {
      ...walletConnectDeclines,
      "a closed pairing": new Error(
        "Connection request reset. Please try again."
      ),
      "a closed AppKit": new Error("Modal closed"),
      "a closed wallet": new Error("User closed modal"),
    },
  },
  Safe: {
    wallet: wallets.safeWallet,
    declines: {
      "safe-wallet-monorepo, useAppCommunicator": new Error(
        "Transaction was rejected"
      ),
    },
    noAccountChange: "changing the Safe reloads the app",
    noDisconnect: "the Safe app's provider emits only `connect`",
  },
  "Ledger Live": {
    wallet: wallets.ledgerLive,
    mayHaveSent: true,
    declines: {
      "refused on the device": Object.assign(new Error("UserRefusedOnDevice"), {
        name: "UserRefusedOnDevice",
      }),
      "refused on the device, by its status": Object.assign(
        new Error("TransactionRefusedOnDevice"),
        { name: "TransactionRefusedOnDevice" }
      ),
      "closed the signing dialog": new Error("Signature interrupted by user"),
    },
    noAccountChange: "the widget chooses the account itself",
    noDisconnect: "Ledger Live is the page's own browser",
  },
  "the host's External Provider": {
    wallet: wallets.hostWallet,
    declines: { "a `cancelled` result": wallets.hostCancellation },
    noAccountChange: "External Provider synchronization reports it",
    noDisconnect: "External Provider synchronization reports it",
  },
  "a Cardano extension": {
    wallet: wallets.cardanoExtension,
    declines: {
      "CIP-30 TxSignError.UserDeclined": { code: 2, info: "user declined" },
      "CIP-30 APIError.Refused": { code: -3, info: "refused" },
    },
    noAccountChange: "CIP-30 has no events",
    noDisconnect: "CIP-30 has no events",
  },
  "a Cosmos extension": {
    wallet: wallets.cosmosExtension,
    declines: {
      ...wordedDeclines,
      "@keplr-wallet/background": new Error("Request rejected"),
    },
    noDisconnect: "Keplr only announces that its key store changed",
    connectDeclines: wordedDeclines,
  },
  "Cosmos WalletConnect": {
    wallet: wallets.cosmosWalletConnect,
    declines: walletConnectDeclines,
  },
  "a Solana Wallet Standard extension": {
    wallet: wallets.solanaStandardWallet({ broadcasts: true }),
    mayHaveSent: true,
    notSent: {
      "an unauthorized account": {
        code: 4100,
        message:
          "The requested method and/or account has not been authorized by the user.",
      },
      "a transaction its node refused at preflight": new Error(
        "Transaction simulation failed: Blockhash not found"
      ),
    },
    unclear: {
      "a transaction that landed before": {
        code: -32_002,
        message:
          "Transaction simulation failed: This transaction has already been processed",
      },
    },
    declines: {
      ...wordedDeclines,
      "the EIP-1193 rejection": Object.assign(
        new Error("User rejected the request."),
        { code: 4001 }
      ),
    },
    connectDeclines: wordedDeclines,
  },
  "a Solana extension that only signs": {
    wallet: wallets.solanaStandardWallet({ broadcasts: false }),
    declines: {
      ...wordedDeclines,
      "the EIP-1193 rejection": Object.assign(
        new Error("User rejected the request."),
        { code: 4001 }
      ),
    },
  },
  Phantom: {
    wallet: wallets.phantomWallet,
    mayHaveSent: true,
    notSent: {
      "another approval still open": {
        code: -32_002,
        message: "Requested resource not available.",
      },
    },
    unclear: {
      "its internal error": { code: -32_603, message: "Unexpected error" },
    },
    declines: {
      ...wordedDeclines,
      "Phantom's provider error": {
        code: 4001,
        message: "User rejected the request.",
      },
    },
  },
  "Solana Mobile Wallet Adapter": {
    wallet: wallets.solanaMobileWallet,
    mayHaveSent: true,
    notSent: {
      "the protocol's ERROR_AUTHORIZATION_FAILED": {
        code: -1,
        message: "authorization not valid",
      },
      "the protocol's ERROR_INVALID_PAYLOADS": {
        code: -2,
        message: "payloads invalid for signing",
      },
    },
    unclear: {
      "the protocol's ERROR_NOT_SUBMITTED": {
        code: -4,
        message: "payloads not submitted",
      },
    },
    declines: {
      ...wordedDeclines,
      "the protocol's ERROR_NOT_SIGNED": {
        code: -3,
        message: "sign request declined",
      },
    },
    connectDeclines: {
      ...wordedDeclines,
      "the protocol's ERROR_AUTHORIZATION_FAILED": {
        code: -1,
        message: "authorization request declined",
      },
    },
    noAccountChange: "the app answers only while it is asked",
    noDisconnect: "the app says so only when it is asked to sign",
  },
  "Solana WalletConnect": {
    wallet: wallets.solanaWalletConnect,
    declines: walletConnectDeclines,
  },
  TronLink: {
    wallet: wallets.tronLink,
    declines: {
      ...wordedDeclines,
      "docs.tronlink.org, a bare string": "Confirmation declined by user",
      "docs.tronlink.org, an error": new Error("Confirmation declined by user"),
    },
    connectDeclines: wordedDeclines,
  },
  "Bitget on Tron": {
    wallet: wallets.tronBitget,
    declines: {
      ...wordedDeclines,
      // Its adapter keeps the words of an `Error` or a string only.
      "only the words `User rejected`": Object.assign(
        new Error("User rejected the request"),
        { code: -32_000 }
      ),
    },
    noAccountChange: "its adapter emits no account events",
    noDisconnect: "its adapter emits no wallet-side disconnect",
  },
  "Ledger on Tron": {
    wallet: wallets.tronLedgerWallet,
    declines: { "refused on the device": ledgerRefusal },
    connectDeclines: {
      "the closed account picker": new Error("Operation is canceled."),
      "the address refused on the device": ledgerRefusal,
    },
    noAccountChange: "the account is picked while connecting",
    noDisconnect: "its adapter emits no wallet-side disconnect",
  },
  "Tron WalletConnect": {
    wallet: wallets.tronWalletConnect,
    declines: walletConnectDeclines,
  },
  Talisman: {
    wallet: wallets.talismanWallet,
    declines: {
      "polkadot{.js}'s signingCancel": new Error("Cancelled"),
      ...wordedDeclines,
    },
    connectDeclines: wordedDeclines,
  },
  SubWallet: {
    wallet: wallets.subWallet,
    declines: {
      ...wordedDeclines,
      "SubWallet-Extension, English": new Error("Rejected by user"),
      "SubWallet-Extension, Japanese": new Error("ユーザーによる拒否された"),
      "SubWallet-Extension, Russian": new Error(
        "Пользователь отклонил запрос."
      ),
    },
  },
  "Substrate WalletConnect": {
    wallet: wallets.substrateWalletConnect,
    declines: walletConnectDeclines,
  },
  TonConnect: {
    wallet: wallets.tonWallet,
    mayHaveSent: true,
    notSent: {
      "TonConnect's BadRequestError": new BadRequestError(),
      "TonConnect's MethodNotSupportedError": new MethodNotSupportedError(),
      "TonConnect's UnknownAppError": new UnknownAppError(),
    },
    unclear: {
      "the UnknownError Tonkeeper sends for a lost answer": new UnknownError(),
      "TonConnect's WalletTransportError": new WalletTransportError(),
    },
    declines: { "TonConnect's UserRejectsError": new UserRejectsError() },
    noAccountChange: "a TonConnect session holds one account",
  },
  Freighter: {
    wallet: wallets.stellarExtension("freighter"),
    declines: {
      "freighter, FreighterApiDeclinedError": {
        code: -4,
        message: "The user rejected this request.",
      },
    },
    noAccountChange: "its API has no events",
    noDisconnect: "its API has no events",
  },
  Albedo: {
    wallet: wallets.stellarExtension("albedo"),
    declines: {
      "@albedo-link/intent": {
        code: -4,
        message: "Action request was rejected by the user.",
      },
    },
    noAccountChange: "its API has no events",
    noDisconnect: "its API has no events",
  },
  xBull: {
    wallet: wallets.stellarExtension("xbull"),
    declines: {
      "xbull-wallet-connect, declined": {
        code: -1,
        message: "Request rejected from the wallet",
      },
      "xbull-wallet-connect, closed": {
        code: -1,
        message: "no elements in sequence",
      },
    },
    failures: {
      "its missing key": {
        code: -1,
        message:
          "Wallet encryption public key is not provided, request rejected.",
      },
    },
    noAccountChange: "its API has no events",
    noDisconnect: "its API has no events",
  },
  LOBSTR: {
    wallet: wallets.stellarExtension("lobstr"),
    declines: {
      "signer-extension-api": { code: -1, message: "User declined access" },
    },
    noAccountChange: "its API has no events",
    noDisconnect: "its API has no events",
  },
  "Stellar WalletConnect": {
    wallet: wallets.stellarWalletConnect,
    declines: walletConnectDeclines,
  },
};

describe.each(Object.entries(rows))("Wallet Signer of %s", (_name, row) => {
  it.live("signs the Yield API's payload", () =>
    Effect.gen(function* () {
      const wallet = yield* connected(row.wallet);

      expect(yield* wallet.sign()).toEqual(wallet.signed);
    }).pipe(Effect.scoped)
  );

  it.live.each(Object.entries(row.declines))(
    "reports a request declined with %s as cancelled, and stays connected",
    ([, cause]) =>
      Effect.gen(function* () {
        const wallet = yield* connected(row.wallet);
        wallet.decline(cause);

        expect(yield* Effect.flip(wallet.sign())).toMatchObject({
          _tag: "WalletRequestCancelledError",
          operation: "transaction",
        });
        expect(
          yield* wallet.connection(({ status }) => status === "connected")
        ).toMatchObject({ address: wallet.address });
      }).pipe(Effect.scoped)
  );

  it.live.each(Object.entries(row.connectDeclines ?? {}))(
    "ends a connect declined with %s without a failure",
    ([, cause]) =>
      Effect.gen(function* () {
        const wallet = yield* mounted(row.wallet);
        wallet.declineConnect?.(cause);

        yield* wallet.service.connect({ connector: wallet.connector });

        expect(yield* wallet.service.connectionAttempt).toEqual({
          _tag: "Idle",
        });
        expect(wallet.config.state.status).toBe("disconnected");
      }).pipe(Effect.scoped)
  );

  it.live.skipIf(row.connectDeclines === undefined)(
    "reports any other connect error as a failure",
    () =>
      Effect.gen(function* () {
        const wallet = yield* mounted(row.wallet);
        wallet.declineConnect?.(new Error("The wallet is locked"));

        yield* wallet.service.connect({ connector: wallet.connector });

        expect(yield* wallet.service.connectionAttempt).toEqual({
          _tag: "Failed",
        });
      }).pipe(Effect.scoped)
  );

  it.live.each(Object.entries(row.failures ?? {}))(
    "reports %s as a failure",
    ([, cause]) =>
      Effect.gen(function* () {
        const wallet = yield* connected(row.wallet);
        wallet.decline(cause);

        expect((yield* Effect.flip(wallet.sign()))._tag).toBe(
          "WalletSigningError"
        );
      }).pipe(Effect.scoped)
  );

  it.live("reports any other wallet error as a failure", () =>
    Effect.gen(function* () {
      const wallet = yield* connected(row.wallet);
      wallet.decline(new Error("The network rejected the fee"));

      expect((yield* Effect.flip(wallet.sign()))._tag).toMatch(
        row.mayHaveSent
          ? /^WalletOutcomeUnknownError$/
          : /^Wallet(Broadcast|Signing)Error$/
      );
    }).pipe(Effect.scoped)
  );

  it.live.each(Object.entries(row.notSent ?? {}))(
    "can be asked again after %s",
    ([, cause]) =>
      Effect.gen(function* () {
        const wallet = yield* connected(row.wallet);
        wallet.decline(cause);

        expect((yield* Effect.flip(wallet.sign()))._tag).toBe(
          "WalletBroadcastError"
        );
      }).pipe(Effect.scoped)
  );

  it.live.each(Object.entries(row.unclear ?? {}))(
    "may have sent the transaction despite %s",
    ([, cause]) =>
      Effect.gen(function* () {
        const wallet = yield* connected(row.wallet);
        wallet.decline(cause);

        expect((yield* Effect.flip(wallet.sign()))._tag).toBe(
          "WalletOutcomeUnknownError"
        );
      }).pipe(Effect.scoped)
  );

  it.live.skipIf(row.noAccountChange !== undefined)(
    `follows an account change (${row.noAccountChange ?? "reported"})`,
    () =>
      Effect.gen(function* () {
        const wallet = yield* connected(row.wallet);
        const next = wallet.switchAccount?.();

        expect(
          yield* wallet.connection(
            ({ address, status }) => address === next && status === "connected"
          )
        ).toMatchObject({ network: wallet.network });
        expect(yield* Effect.flip(wallet.sign())).toMatchObject({
          _tag: "WalletOwnerMismatchError",
          reason: "account-changed",
        });
      }).pipe(Effect.scoped)
  );

  it.live.skipIf(row.noAccountChange !== undefined)(
    `refuses a command of the account it left (${row.noAccountChange ?? "reported"})`,
    () =>
      Effect.gen(function* () {
        const wallet = yield* connected(row.wallet);
        const { connection } = yield* wallet.state;
        const next = wallet.switchAccount?.();
        yield* Effect.promise(() =>
          vi.waitFor(() => {
            expect(getConnection(wallet.config).address).toBe(next);
          })
        );

        // The connector has moved, but the command was routed before.
        const refused = yield* Effect.flip(
          routeWalletTransaction(
            { actions: wallet.actions, state: connection },
            {
              ...wallet.command,
              owner: { address: wallet.address, network: wallet.network },
            }
          )
        );

        expect(refused).toMatchObject({
          _tag: "WalletOwnerMismatchError",
          reason: "account-changed",
        });
        expect(wallet.requests?.()).toBe(0);
      }).pipe(Effect.scoped)
  );

  it.live.skipIf(row.noDisconnect !== undefined)(
    `follows a wallet-side disconnect (${row.noDisconnect ?? "reported"})`,
    () =>
      Effect.gen(function* () {
        const wallet = yield* connected(row.wallet);
        wallet.disconnect?.();

        yield* wallet.connection(({ status }) => status === "disconnected");
      }).pipe(Effect.scoped)
  );

  it.live("releases its listeners with the Widget Instance", () =>
    Effect.gen(function* () {
      const wallet = yield* connected(row.wallet);
      yield* wallet.unmount;
      const reported = vi.fn();
      wallet.connector.emitter.on("change", reported);
      wallet.connector.emitter.on("disconnect", reported);

      wallet.switchAccount?.();
      wallet.disconnect?.();

      expect(reported).not.toHaveBeenCalled();
      expect(wallet.listeners()).toBe(0);
    }).pipe(Effect.scoped)
  );

  it.live(
    "attaches no listener for a connect that outlives the Widget Instance",
    () =>
      Effect.gen(function* () {
        const wallet = yield* mounted(row.wallet);
        const prompt = wallet.holdConnect?.();
        const connecting = wallet.connector.connect().catch(() => undefined);
        yield* Effect.promise(async () => prompt?.asked);
        yield* wallet.unmount;
        const reported = vi.fn();
        wallet.connector.emitter.on("change", reported);
        wallet.connector.emitter.on("disconnect", reported);

        prompt?.approve();
        // Some connectors leave a connect they no longer follow pending.
        yield* Effect.promise(() => connecting).pipe(
          Effect.timeoutOption("50 millis")
        );
        wallet.switchAccount?.();
        wallet.disconnect?.();

        expect(reported).not.toHaveBeenCalled();
        expect(wallet.listeners()).toBe(0);
      }).pipe(Effect.scoped)
  );
});

it.live(
  "ends a request the Mobile Wallet Adapter's app no longer authorizes",
  () =>
    Effect.gen(function* () {
      const wallet = yield* connected(wallets.solanaMobileWallet);
      wallet.disconnect?.();

      expect(
        yield* Effect.flip(wallet.sign()).pipe(Effect.timeout("2 seconds"))
      ).toMatchObject({
        _tag: "WalletOwnerMismatchError",
        reason: "disconnected",
      });
      expect(wallet.requests?.()).toBe(0);
      yield* wallet.connection(({ status }) => status === "disconnected");
    }).pipe(Effect.scoped)
);

type MobileApp = Effect.Success<typeof wallets.makeSolanaMobile>["app"];

describe.each<[string, (app: MobileApp) => void]>([
  ["whose overlay the user dismissed", (app) => app.dismissOverlay()],
  ["whose session dropped", (app) => app.dropSession()],
])("A Mobile Wallet Adapter request %s", (_name, end) => {
  /** How a request ends that the app has, but never answers. */
  const unanswered = Effect.fnUntraced(function* (
    prepare: (app: MobileApp) => void
  ) {
    const mobile = Promise.withResolvers<MobileApp>();
    const wallet = yield* connected(
      Effect.map(wallets.makeSolanaMobile, ({ app, wallet }) => {
        prepare(app);
        mobile.resolve(app);
        return wallet;
      })
    );
    const app = yield* Effect.promise(() => mobile.promise);
    const { asked } = app.answer.hold();
    const signing = yield* Effect.flip(wallet.sign()).pipe(
      Effect.forkScoped({ startImmediately: true })
    );
    yield* Effect.promise(() => asked);
    end(app);
    return yield* Fiber.join(signing).pipe(Effect.timeout("2 seconds"));
  }, Effect.scoped);

  it.live("may have been sent by the app", () =>
    Effect.gen(function* () {
      expect(yield* unanswered(() => {})).toMatchObject({
        _tag: "WalletOutcomeUnknownError",
      });
    })
  );

  it.live("was not sent by an app that only signs", () =>
    Effect.gen(function* () {
      expect(yield* unanswered((app) => app.signOnly())).toMatchObject({
        _tag: "WalletBroadcastError",
      });
    })
  );
});

it.live(
  "sent nothing when the browser kept the Mobile Wallet Adapter from its app",
  () =>
    Effect.gen(function* () {
      const wallet = yield* connected(
        Effect.map(wallets.makeSolanaMobile, ({ app, wallet }) => ({
          ...wallet,
          disconnect: () => app.setLocalNetwork("denied"),
        }))
      );
      wallet.disconnect?.();

      expect(yield* Effect.flip(wallet.sign())).toMatchObject({
        _tag: "WalletBroadcastError",
      });
      expect(wallet.requests?.()).toBe(0);
    }).pipe(Effect.scoped)
);

it.live("sent nothing for a Solana account its wallet only signs for", () =>
  Effect.gen(function* () {
    const wallet = yield* connected(
      wallets.solanaStandardWallet({
        broadcasts: true,
        accountBroadcasts: false,
      })
    );
    expect(yield* wallet.sign()).toEqual(wallet.signed);
    wallet.decline(new Error("The network rejected the fee"));

    expect(yield* Effect.flip(wallet.sign())).toMatchObject({
      _tag: "WalletBroadcastError",
    });
  }).pipe(Effect.scoped)
);

it.live("stops watching the page once the Mobile Wallet Adapter answered", () =>
  Effect.gen(function* () {
    const wallet = yield* connected(
      Effect.map(wallets.makeSolanaMobile, ({ app, wallet }) => ({
        ...wallet,
        listeners: app.overlayObservers,
      }))
    );
    yield* wallet.sign();

    expect(wallet.listeners()).toBe(0);
  }).pipe(Effect.scoped)
);

/**
 * `@walletconnect/sign-client`'s rejection of a request nobody answered for
 * five minutes, also when the answer waited for a suspended page.
 */
const expiredRequest = Object.assign(
  new Error("Request expired. Please try again."),
  { code: 6 }
);

it.live(
  "cannot say what became of a WalletConnect send whose request expired",
  () =>
    Effect.gen(function* () {
      const wallet = yield* connected(wallets.evmWalletConnect);
      wallet.decline(expiredRequest);

      expect(yield* Effect.flip(wallet.sign())).toMatchObject({
        _tag: "WalletOutcomeUnknownError",
      });
    }).pipe(Effect.scoped)
);

it.live.each([
  ["Cosmos", wallets.cosmosWalletConnect],
  ["Solana", wallets.solanaWalletConnect],
  ["Stellar", wallets.stellarWalletConnect],
  ["Substrate", wallets.substrateWalletConnect],
  ["Tron", wallets.tronWalletConnect],
] as const)(
  "sent nothing when a %s WalletConnect request to sign expired",
  ([, make]) =>
    Effect.gen(function* () {
      const wallet = yield* connected(make);
      wallet.decline(expiredRequest);

      expect((yield* Effect.flip(wallet.sign()))._tag).toMatch(
        /^Wallet(Broadcast|Signing)Error$/
      );
    }).pipe(Effect.scoped)
);

it.live(
  "connects again after the user dismissed the Mobile Wallet Adapter's overlay",
  () =>
    Effect.gen(function* () {
      const wallet = yield* mounted(
        Effect.map(wallets.makeSolanaMobile, ({ app, wallet }) => ({
          ...wallet,
          disconnect: app.dismissOverlay,
        }))
      );
      const prompt = wallet.holdConnect?.();
      const connecting = wallet.connector.connect().then(
        () => "connected",
        (error: unknown) => (isWalletRejection(error) ? "cancelled" : "failed")
      );
      yield* Effect.promise(async () => prompt?.asked);
      wallet.disconnect?.();
      expect(
        yield* Effect.promise(() => connecting).pipe(
          Effect.timeout("2 seconds")
        )
      ).toBe("cancelled");

      prompt?.approve();
      const { accounts } = yield* Effect.promise(() =>
        wallet.connector.connect()
      );
      expect(accounts).toHaveLength(1);
    }).pipe(Effect.scoped)
);

it.live("leaves no listener on a TronLink found after the Widget ended", () =>
  Effect.gen(function* () {
    const found = Promise.withResolvers<void>();
    const wallet = yield* mounted(wallets.tronLinkFound(found.promise));
    yield* wallet.unmount;

    found.resolve();
    yield* Effect.sleep("20 millis");

    expect(wallet.listeners()).toBe(0);
  }).pipe(Effect.scoped)
);

it.live(
  "disconnects when Phantom moves to an account the site may not see",
  () =>
    Effect.gen(function* () {
      const wallet = yield* connected(
        Effect.map(wallets.makePhantom, (phantom) => ({
          ...phantom.wallet,
          // Phantom announces such an account as none.
          disconnect: () => phantom.events.emit("accountChanged", null),
        }))
      );
      wallet.disconnect?.();

      yield* wallet.connection(({ status }) => status === "disconnected");
      const { address } = yield* wallet.reconnect;
      expect(address).toBe(wallet.address);
    }).pipe(Effect.scoped)
);
