import { describe, expect, it, vi } from "@effect/vitest";
import {
  type Config,
  type Connector,
  ConnectorAlreadyConnectedError,
} from "@wagmi/core";
import { getConnection, getConnectors } from "@wagmi/core/actions";
import {
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Stream,
  SubscriptionRef,
} from "effect";
import { TestClock } from "effect/testing";
import { BaseError, UserRejectedRequestError, zeroAddress } from "viem";
import { mainnet, optimism } from "viem/chains";

import {
  type WalletAddress,
  WalletSignature,
} from "../../../src/domain/identity/identifiers.ts";
import type { WalletNetwork } from "../../../src/domain/wallet/network.ts";
import { WalletScopeOwnerKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { asWidgetConnector } from "../../../src/services/wallet/internal/adapters/wallet-signer.ts";
import { SolanaPlatform } from "../../../src/services/wallet/internal/platform/solana-platform.ts";
import {
  type WagmiCoreObservation,
  type WagmiPlatformService,
} from "../../../src/services/wallet/internal/platform/wagmi-platform.ts";
import { WalletBootstrapError } from "../../../src/services/wallet/internal/runtime/bootstrap.ts";
import {
  WalletStorageCleanup,
  WalletStorageCleanupError,
} from "../../../src/services/wallet/internal/runtime/wallet-storage-cleanup.ts";
import { WalletBootstrapSourceReadError } from "../../../src/services/wallet/wallet-bootstrap-source.ts";
import { WalletChainSelection } from "../../../src/services/wallet/wallet-chain-selection.ts";
import { walletChoices } from "../../../src/services/wallet/wallet-choices.ts";
import type { WalletSwitchChainInput } from "../../../src/services/wallet/wallet-commands.ts";
import {
  WalletConnectorSource,
  type WalletListFactory,
} from "../../../src/services/wallet/wallet-connector-source.ts";
import {
  WalletBroadcastError,
  WalletConnectionError,
  WalletSigningError,
  WalletTestnetError,
} from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { WalletService } from "../../../src/services/wallet/wallet-service.ts";
import type { WalletCoreState } from "../../../src/services/wallet/wallet-state.ts";
import type { BorrowTransactionMeta } from "../../../src/services/wallet/wallet-transactions.ts";
import { yieldApiYieldFixture } from "../../fixtures/index.ts";
import { stubWalletModal } from "../../support/wallet-modal.ts";
import {
  emptySolanaPlatform,
  makeWalletServiceLayer,
  servingWagmi,
} from "../../support/wallet-service-layer.ts";
import {
  makeDefaultConfig,
  makeWalletTestController,
} from "./wallet-test-controller.ts";

/** A Solana platform that records each runtime it makes. */
const countingSolanaPlatform = () => {
  const made = vi.fn();
  return {
    made,
    platform: SolanaPlatform.of({
      makeRuntime: Effect.sync(made).pipe(
        Effect.andThen(emptySolanaPlatform.makeRuntime)
      ),
    }),
  };
};

/** A disconnected Wagmi config's snapshot, published once. */
const observeConfig = (wagmiConfig: Config): WagmiCoreObservation => {
  const core = {
    connection: getConnection(wagmiConfig),
    connectors: getConnectors(wagmiConfig),
  };
  return {
    current: Effect.succeed(core),
    states: Stream.concat(Stream.succeed(core), Stream.never),
  };
};

/** A controller for a connected EVM wallet on Ethereum or Optimism. */
const makeEvmController = (
  actions: Record<string, unknown>,
  wagmiConfig: Config = makeDefaultConfig()
) =>
  makeWalletTestController({
    actions,
    evmConfig: {
      evmChains: [mainnet, optimism],
      evmChainsMap: {
        ethereum: { network: "ethereum", wagmiChain: mainnet },
        optimism: { network: "optimism", wagmiChain: optimism },
      },
    },
    queryParamsInitChainId: undefined,
    wagmiConfig,
  });

const ownerAddress = "0x0000000000000000000000000000000000000001";
const otherAddress = "0x0000000000000000000000000000000000000002";
const transactionHash = `0x${"1".repeat(64)}`;

const connector = {
  id: "injected",
  name: "Injected",
  type: "injected",
  uid: "injected-uid",
} as unknown as Connector;

const connection = ({
  address = ownerAddress,
  chain = mainnet,
  connector: connected = connector,
}: {
  readonly address?: `0x${string}`;
  /** Null for a chain the Widget does not configure. */
  readonly chain?: typeof mainnet | typeof optimism | null;
  readonly connector?: Connector;
} = {}): WalletCoreState["connection"] => ({
  address,
  addresses: [address],
  chain: chain ?? undefined,
  chainId: chain?.id ?? 324,
  connector: connected,
  isConnected: true,
  isConnecting: false,
  isDisconnected: false,
  isReconnecting: false,
  status: "connected",
});

const expectedOwner = new WalletScopeOwnerKey({
  address: ownerAddress as WalletAddress,
  network: "ethereum",
});

const anyConnector = (uid: string) =>
  ({ uid, id: uid }) as Config["connectors"][number];

// ---------------------------------------------------------------------------
// Signing contract
// ---------------------------------------------------------------------------

const typedData = {
  domain: { chainId: 1, name: "Test" },
  message: { owner: zeroAddress },
  primaryType: "Authorization",
  types: { Authorization: [{ name: "owner", type: "address" }] },
};

const transaction = JSON.stringify({
  chainId: 1,
  data: "0x1234",
  from: ownerAddress,
  gasLimit: "21000",
  gasPrice: "7",
  nonce: 1,
  to: zeroAddress,
  type: 0,
  value: "12",
});

const makeOwnerLayer = ({
  core,
  failure,
  signMessage = Effect.succeed("0xmessage"),
}: {
  readonly core: SubscriptionRef.SubscriptionRef<WalletCoreState>;
  /** The wallet's own error, as its adapter reports it, for every signing action. */
  readonly failure?: Readonly<{ readonly cause: unknown }>;
  readonly signMessage?: Effect.Effect<string>;
}) =>
  makeWalletServiceLayer({
    enabledNetworks: Effect.succeed(
      new Set<WalletNetwork>(["ethereum", "optimism"])
    ),
    wagmi: servingWagmi(
      makeEvmController(
        failure === undefined
          ? {
              sendEvmTransaction: () =>
                Effect.succeed({
                  broadcasted: true,
                  signedTx: transactionHash,
                }),
              signMessage: () => signMessage,
              signTypedData: () => Effect.succeed("0xtyped"),
            }
          : {
              sendEvmTransaction: () =>
                Effect.fail(
                  new WalletBroadcastError({
                    cause: failure.cause,
                    customMessage: null,
                  })
                ),
              signMessage: () =>
                Effect.fail(
                  new WalletSigningError({
                    cause: failure.cause,
                    operation: "message",
                  })
                ),
              signTypedData: () =>
                Effect.fail(
                  new WalletSigningError({
                    cause: failure.cause,
                    operation: "typed-data",
                  })
                ),
            }
      ),
      {
        current: SubscriptionRef.get(core),
        states: SubscriptionRef.changes(core),
      }
    ),
  });

/** Moves the wallet to `next` after the workflow captured its owner and waits until Wallet State shows it. */
const changeWallet = (
  core: SubscriptionRef.SubscriptionRef<WalletCoreState>,
  next: WalletCoreState["connection"]
) =>
  Effect.gen(function* () {
    const wallet = yield* WalletService;
    const changed = yield* wallet.states.pipe(
      Stream.filter(
        (state) =>
          state.connection.status === "connected" &&
          state.connection.address === next.address &&
          state.connection.chain.id === next.chainId
      ),
      Stream.runHead,
      Effect.map(Option.getOrThrow),
      Effect.forkChild({ startImmediately: true })
    );
    yield* SubscriptionRef.set(core, {
      connection: next,
      connectors: [connector],
    });
    yield* Fiber.join(changed);
  });

const signEach = Effect.gen(function* () {
  const wallet = yield* WalletService;
  return {
    message: yield* wallet
      .signMessage({ expectedOwner, message: "hello" })
      .pipe(Effect.result),
    transaction: yield* wallet
      .signTransaction({
        execution: Symbol("Execution"),
        expectedOwner,
        family: "yield",
        ledgerHwAppId: null,
        network: "ethereum",
        tx: transaction,
        txMeta: {} as never,
      })
      .pipe(Effect.result),
    typedData: yield* wallet
      .signTypedData({
        expectedOwner,
        txMeta: {} as BorrowTransactionMeta,
        typedData,
      })
      .pipe(Effect.result),
  };
});

const mismatch = (
  operation: "message" | "transaction" | "typed-data",
  reason: "account-changed" | "network-changed"
) => ({
  _tag: "Failure",
  failure: { _tag: "WalletOwnerMismatchError", operation, reason },
});

const cancelled = (operation: "message" | "transaction" | "typed-data") => ({
  _tag: "Failure",
  failure: { _tag: "WalletRequestCancelledError", operation },
});

describe("wallet service contract", () => {
  it.effect("signs every command for the expected Wallet Scope Owner", () =>
    Effect.gen(function* () {
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: connection(),
        connectors: [connector],
      });

      expect(
        yield* signEach.pipe(
          Effect.scoped,
          Effect.provide(makeOwnerLayer({ core }))
        )
      ).toMatchObject({
        message: { _tag: "Success", success: "0xmessage" },
        transaction: {
          _tag: "Success",
          success: { broadcasted: true, signedTx: transactionHash },
        },
        typedData: { _tag: "Success", success: "0xtyped" },
      });
    })
  );

  it.effect(
    "rejects signing when the account changed after the workflow started",
    () =>
      Effect.gen(function* () {
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connection(),
          connectors: [connector],
        });

        expect(
          yield* Effect.gen(function* () {
            yield* changeWallet(core, connection({ address: otherAddress }));
            return yield* signEach;
          }).pipe(Effect.scoped, Effect.provide(makeOwnerLayer({ core })))
        ).toMatchObject({
          message: mismatch("message", "account-changed"),
          transaction: mismatch("transaction", "account-changed"),
          typedData: mismatch("typed-data", "account-changed"),
        });
      })
  );

  it.effect(
    "rejects signing when the network changed after the workflow started",
    () =>
      Effect.gen(function* () {
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connection(),
          connectors: [connector],
        });

        expect(
          yield* Effect.gen(function* () {
            yield* changeWallet(core, connection({ chain: optimism }));
            return yield* signEach;
          }).pipe(Effect.scoped, Effect.provide(makeOwnerLayer({ core })))
        ).toMatchObject({
          message: mismatch("message", "network-changed"),
          transaction: mismatch("transaction", "network-changed"),
          typedData: mismatch("typed-data", "network-changed"),
        });
      })
  );

  it.effect("keeps a started command on the owner it was checked against", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: connection(),
        connectors: [connector],
      });
      const layer = makeOwnerLayer({
        core,
        signMessage: Deferred.succeed(started, undefined).pipe(
          Effect.andThen(Deferred.await(release)),
          Effect.as("0xstarted")
        ),
      });

      expect(
        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const signing = yield* wallet
            .signMessage({ expectedOwner, message: "hello" })
            .pipe(Effect.forkChild({ startImmediately: true }));
          yield* Deferred.await(started);
          yield* changeWallet(core, connection({ address: otherAddress }));
          yield* Deferred.succeed(release, undefined);
          return yield* Fiber.join(signing);
        }).pipe(Effect.scoped, Effect.provide(layer))
      ).toBe("0xstarted");
    })
  );

  it.effect("keeps an in-flight command on its captured routing context", () =>
    Effect.gen(function* () {
      const firstStarted = yield* Deferred.make<void>();
      const firstRelease = yield* Deferred.make<void>();
      const enrichmentStarted = yield* Deferred.make<void>();
      const enrichmentRelease =
        yield* Deferred.make<ReadonlyArray<typeof mainnet>>();
      const routed: string[] = [];
      const signsAs = (uid: string) =>
        asWidgetConnector({
          releaseListeners: () => {},
          signer: {
            signTransaction: () => Effect.die("unused"),
            signMessage: ({ message }) =>
              Effect.gen(function* () {
                routed.push(uid);
                if (message === "first") {
                  yield* Deferred.succeed(firstStarted, undefined);
                  yield* Deferred.await(firstRelease);
                }
                return WalletSignature.make(uid);
              }),
          },
        });
      const firstConnector = {
        ...signsAs("first-uid"),
        id: "first",
        name: "First",
        type: "injected",
        uid: "first-uid",
      } as unknown as Connector;
      const secondConnector = {
        ...signsAs("second-uid"),
        $filteredChains: Stream.fromEffect(
          Effect.gen(function* () {
            yield* Deferred.succeed(enrichmentStarted, undefined);
            return yield* Deferred.await(enrichmentRelease);
          })
        ),
        id: "second",
        name: "Second",
        type: "injected",
        uid: "second-uid",
      } as unknown as Connector;
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: connection({ connector: firstConnector }),
        connectors: [firstConnector, secondConnector],
      });
      const layer = makeOwnerLayer({ core });

      const result = yield* Effect.scoped(
        Effect.gen(function* () {
          const wallet = yield* WalletService;
          const first = yield* wallet
            .signMessage({ expectedOwner, message: "first" })
            .pipe(Effect.forkChild({ startImmediately: true }));
          yield* Deferred.await(firstStarted);
          const changed = yield* wallet.states.pipe(
            Stream.filter(
              (state) =>
                state.connection.status === "connected" &&
                state.connection.connector.uid === secondConnector.uid
            ),
            Stream.runHead,
            Effect.map(Option.getOrThrow),
            Effect.forkChild({ startImmediately: true })
          );
          yield* SubscriptionRef.set(core, {
            connection: connection({ connector: secondConnector }),
            connectors: [firstConnector, secondConnector],
          });
          yield* Deferred.await(enrichmentStarted);
          const duringTransition = yield* wallet
            .signMessage({ expectedOwner, message: "during-transition" })
            .pipe(Effect.result);
          yield* Deferred.succeed(enrichmentRelease, [mainnet]);
          yield* Fiber.join(changed);
          const second = yield* wallet.signMessage({
            expectedOwner,
            message: "second",
          });
          yield* Deferred.succeed(firstRelease, undefined);
          return {
            duringTransition,
            first: yield* Fiber.join(first),
            second,
          };
        }).pipe(Effect.provide(layer))
      );

      expect(result).toMatchObject({
        duringTransition: {
          _tag: "Failure",
          failure: {
            _tag: "WalletOwnerMismatchError",
            operation: "message",
            reason: "disconnected",
          },
        },
        first: "first-uid",
        second: "second-uid",
      });
      expect(routed).toEqual(["first-uid", "second-uid"]);
    })
  );

  it.effect.each([
    [
      "wagmi wraps the wallet's EIP-1193 rejection",
      new BaseError("Transaction failed.", {
        cause: new UserRejectedRequestError(
          new Error("User denied transaction signature.")
        ),
      }),
    ],
    [
      "the wallet sends another code",
      new BaseError("Transaction failed.", {
        cause: Object.assign(new Error("User rejected the request"), {
          code: -32_000,
        }),
      }),
    ],
    [
      "the wallet sends no code",
      new Error("MetaMask Message Signature: User denied message signature."),
    ],
  ])("reports a rejected request as cancelled when %s", ([, cause]) =>
    Effect.gen(function* () {
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: connection(),
        connectors: [connector],
      });

      expect(
        yield* signEach.pipe(
          Effect.scoped,
          Effect.provide(makeOwnerLayer({ core, failure: { cause } }))
        )
      ).toMatchObject({
        message: cancelled("message"),
        transaction: cancelled("transaction"),
        typedData: cancelled("typed-data"),
      });
    })
  );

  it.effect.each([
    [
      "a wallet failure",
      new BaseError("Transaction failed.", {
        cause: new Error("insufficient funds for gas * price + value"),
      }),
      "WalletBroadcastError",
    ],
    // It may have been sent.
    ["a wallet failure without detail", undefined, "WalletOutcomeUnknownError"],
  ] as const)("keeps %s a failure", ([, cause, unsent]) =>
    Effect.gen(function* () {
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: connection(),
        connectors: [connector],
      });

      expect(
        yield* signEach.pipe(
          Effect.scoped,
          Effect.provide(makeOwnerLayer({ core, failure: { cause } }))
        )
      ).toMatchObject({
        message: { failure: { _tag: "WalletSigningError" } },
        transaction: { failure: { _tag: unsent } },
        typedData: { failure: { _tag: "WalletSigningError" } },
      });
    })
  );
});

describe("Wallet network selection", () => {
  const selectionLayer = (
    core: SubscriptionRef.SubscriptionRef<WalletCoreState>,
    switchChain: (
      input: WalletSwitchChainInput
    ) => Effect.Effect<{ id: number }>,
    events = new EventTarget()
  ) =>
    WalletChainSelection.layer.pipe(
      Layer.provideMerge(
        makeWalletServiceLayer({
          events,
          wagmi: servingWagmi(makeEvmController({ switchChain }), {
            current: SubscriptionRef.get(core),
            states: SubscriptionRef.changes(core),
          }),
        })
      )
    );

  /** Ledger Live without an account on either network. */
  const ledgerConnector = (
    requestAndSwitchAccount: (
      chain: typeof mainnet | typeof optimism
    ) => Effect.Effect<typeof mainnet | typeof optimism>
  ) => ({
    ...connector,
    id: "ledgerLive",
    switchChain: async () => optimism,
    noAccountPlaceholder: ownerAddress,
    $filteredChains: Stream.succeed([mainnet, optimism]),
    $accountsOnCurrentChain: Stream.succeed([]),
    $currentAccountId: Stream.succeed(undefined),
    $disabledChains: Stream.succeed([mainnet, optimism]),
    requestAndSwitchAccount,
  });

  it.effect(
    "closes the network picker when Wallet State follows an added Ledger account after its answer",
    () =>
      Effect.gen(function* () {
        const answered = yield* Deferred.make<void>();
        const ledger = ledgerConnector((chain) =>
          Deferred.succeed(answered, undefined).pipe(Effect.as(chain))
        );
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connection({ connector: ledger }),
          connectors: [ledger],
        });
        yield* Effect.gen(function* () {
          const selection = yield* WalletChainSelection;
          const modal = yield* WalletModal;
          yield* modal.chainOpen.set(true);
          const pending = yield* Effect.forkChild(
            selection.select(optimism.id)
          );
          yield* Deferred.await(answered);
          yield* TestClock.adjust("100 millis");

          yield* changeWallet(
            core,
            connection({
              connector: ledger,
              address: otherAddress,
              chain: optimism,
            })
          );
          yield* Fiber.join(pending);
          expect(yield* modal.chainOpen.current).toBe(false);
        }).pipe(
          Effect.provide(selectionLayer(core, () => Effect.succeed(optimism)))
        );
      })
  );

  it.effect(
    "does not close a replacement account's network dialog after a stale switch",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();
        const connected = { ...connector, switchChain: async () => optimism };
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connection({ connector: connected }),
          connectors: [connected],
        });
        const layer = selectionLayer(core, () =>
          Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.as(optimism)
          )
        );
        yield* Effect.gen(function* () {
          const selection = yield* WalletChainSelection;
          const modal = yield* WalletModal;
          yield* modal.chainOpen.set(true);
          const pending = yield* Effect.forkChild(
            selection.select(optimism.id)
          );
          yield* Deferred.await(started);
          yield* changeWallet(
            core,
            connection({
              connector: connected,
              address: otherAddress,
              chain: optimism,
            })
          );
          yield* Deferred.succeed(release, undefined);
          yield* Fiber.join(pending);
          expect(yield* modal.chainOpen.current).toBe(true);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "switches only for host and direct recovery, adds a missing Ledger account for a picker or placeholder",
    () =>
      Effect.gen(function* () {
        const events = new EventTarget();
        const clicks: string[] = [];
        events.addEventListener("yield-track", (event) => {
          const detail = (event as CustomEvent<{ event: string }>).detail;
          if (detail.event === "Add ledger account clicked")
            clicks.push(detail.event);
        });
        const switchChain = vi.fn((_input: WalletSwitchChainInput) =>
          Effect.succeed(optimism)
        );
        const started = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();
        const requestAndSwitchAccount = vi.fn(
          (chain: typeof mainnet | typeof optimism) =>
            chain.id === mainnet.id
              ? Effect.succeed(chain)
              : Deferred.succeed(started, undefined).pipe(
                  Effect.andThen(Deferred.await(release)),
                  Effect.as(chain)
                )
        );
        const ledger = ledgerConnector(requestAndSwitchAccount);
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connection({ connector: ledger }),
          connectors: [ledger],
        });
        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const modal = yield* WalletModal;
          const { addAccount } = walletChoices(yield* wallet.state);
          if (!addAccount)
            return yield* Effect.die("Expected a placeholder account");
          yield* modal.chainOpen.set(true);
          yield* wallet.selectNetwork({ intent: "Host", chainId: optimism.id });
          yield* wallet.selectNetwork({
            intent: "Recovery",
            chainId: optimism.id,
            expected: addAccount,
          });
          yield* wallet.selectNetwork({ intent: "Host", chainId: 137 });
          expect(switchChain).toHaveBeenCalledTimes(2);
          expect(switchChain).toHaveBeenCalledWith({
            connector: ledger,
            chainId: optimism.id,
          });
          expect(requestAndSwitchAccount).not.toHaveBeenCalled();
          expect(clicks).toEqual([]);

          // The placeholder request doesn't own the header's dialog.
          yield* wallet.addAccount(addAccount);
          expect(yield* modal.chainOpen.current).toBe(true);
          const selection = yield* WalletChainSelection;
          const pending = yield* Effect.forkChild(
            selection.select(optimism.id)
          );
          yield* Deferred.await(started);
          yield* changeWallet(
            core,
            connection({
              connector: ledger,
              address: otherAddress,
              chain: optimism,
            })
          );
          yield* Deferred.succeed(release, undefined);
          yield* Fiber.join(pending);
          expect(requestAndSwitchAccount.mock.calls).toEqual([
            [mainnet],
            [optimism],
          ]);
          expect(clicks).toEqual([
            "Add ledger account clicked",
            "Add ledger account clicked",
          ]);
          expect(yield* modal.chainOpen.current).toBe(false);
        }).pipe(Effect.provide(selectionLayer(core, switchChain, events)));
      })
  );
});

// ---------------------------------------------------------------------------
// Acquisition and connection attempts
// ---------------------------------------------------------------------------

/** A WalletService whose wallet connects through `connect`. */
const makeConnectingLayer = (connect: (input: never) => unknown) => {
  const wagmiConfig = makeDefaultConfig();
  return makeWalletServiceLayer({
    wagmi: servingWagmi(
      makeWalletTestController({ actions: { connect }, wagmiConfig }),
      observeConfig(wagmiConfig)
    ),
  });
};

describe("WalletService acquisition", () => {
  it.effect(
    "interrupts a connection when its picker closes, leaving the reopened picker open",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();
        const continued = { value: false };
        const layer = makeConnectingLayer(() =>
          Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.andThen(
              Effect.sync(() => {
                continued.value = true;
              })
            ),
            Effect.as({ accounts: [], chainId: 1 })
          )
        );
        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const modal = yield* WalletModal;
          yield* modal.openConnect;
          const pending = yield* Effect.forkChild(
            wallet.connect({ connector: anyConnector("wallet") })
          );
          yield* Deferred.await(started);
          expect(yield* modal.connectOpen.current).toBe(true);
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Pending" });
          yield* modal.connectOpen.set(false);
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Idle" });
          yield* modal.openConnect;
          yield* Deferred.succeed(release, undefined);
          expect(Exit.hasInterrupts(yield* Fiber.await(pending))).toBe(true);
          expect(continued.value).toBe(false);
          expect(yield* modal.connectOpen.current).toBe(true);
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Idle" });
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "keeps a reopened picker's attempt when the abandoned wallet approves",
    () =>
      Effect.gen(function* () {
        const firstStarted = yield* Deferred.make<void>();
        const firstApproval = yield* Deferred.make<void>();
        const secondStarted = yield* Deferred.make<void>();
        const secondApproval = yield* Deferred.make<void>();
        const layer = makeConnectingLayer(
          (input: { connector: { uid: string } }) =>
            input.connector.uid === "first"
              ? Deferred.succeed(firstStarted, undefined).pipe(
                  Effect.andThen(Deferred.await(firstApproval)),
                  Effect.as({ accounts: [], chainId: 1 })
                )
              : Deferred.succeed(secondStarted, undefined).pipe(
                  Effect.andThen(Deferred.await(secondApproval)),
                  Effect.as({ accounts: [], chainId: 1 })
                )
        );
        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const modal = yield* WalletModal;
          yield* modal.openConnect;
          const first = yield* Effect.forkChild(
            wallet.connect({ connector: anyConnector("first") })
          );
          yield* Deferred.await(firstStarted);
          yield* modal.openConnect;
          const second = yield* Effect.forkChild(
            wallet.connect({ connector: anyConnector("second") })
          );
          yield* Deferred.await(secondStarted);

          yield* Deferred.succeed(firstApproval, undefined);
          expect(Exit.hasInterrupts(yield* Fiber.await(first))).toBe(true);
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Pending" });
          expect(yield* modal.connectOpen.current).toBe(true);

          yield* Deferred.succeed(secondApproval, undefined);
          yield* Fiber.join(second);
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Idle" });
          expect(yield* modal.connectOpen.current).toBe(false);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("allows only one wallet connection prompt at a time", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const connect = vi.fn(() =>
        Deferred.succeed(started, undefined).pipe(
          Effect.andThen(Deferred.await(release)),
          Effect.as({ accounts: [], chainId: 1 })
        )
      );
      const layer = makeConnectingLayer(connect);

      yield* Effect.gen(function* () {
        const wallet = yield* WalletService;
        const first = yield* Effect.forkChild(
          wallet.connect({ connector: anyConnector("first") })
        );
        yield* Deferred.await(started);
        yield* wallet.connect({ connector: anyConnector("second") });
        expect(connect).toHaveBeenCalledTimes(1);
        expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Pending" });

        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(first);
        expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Idle" });
      }).pipe(Effect.provide(layer));
    })
  );

  it.effect(
    "treats native wallet dismissal as cancellation and permits retry",
    () =>
      Effect.gen(function* () {
        const connect = vi.fn(() =>
          Effect.fail(
            new WalletConnectionError({
              operation: "connect",
              cause: { code: 4001, message: "Request rejected" },
            })
          )
        );
        const layer = makeConnectingLayer(connect);

        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const modal = yield* WalletModal;
          yield* modal.openConnect;
          const walletConnect = anyConnector("wallet-connect");
          yield* wallet.connect({ connector: walletConnect });
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Idle" });
          expect(yield* modal.connectOpen.current).toBe(true);
          yield* wallet.connect({ connector: walletConnect });
          expect(connect).toHaveBeenCalledTimes(2);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("reports a wallet on a test network apart from a failure", () =>
    Effect.gen(function* () {
      const layer = makeConnectingLayer(() =>
        Effect.fail(
          new WalletConnectionError({
            operation: "connect",
            cause: new WalletTestnetError({ walletId: "tonconnect" }),
          })
        )
      );
      yield* Effect.gen(function* () {
        const wallet = yield* WalletService;
        const modal = yield* WalletModal;
        yield* modal.openConnect;
        yield* wallet.connect({ connector: anyConnector("tonconnect") });
        expect(yield* wallet.connectionAttempt).toEqual({
          _tag: "TestnetWallet",
        });
        expect(yield* modal.connectOpen.current).toBe(true);
      }).pipe(Effect.provide(layer));
    })
  );

  it.effect.each([
    { network: "a supported", current: connection(), offersSwitch: false },
    {
      network: "an unsupported",
      current: connection({ chain: null }),
      offersSwitch: true,
    },
  ])(
    "takes the wallet already connected on $network network as connected",
    ({ current, offersSwitch }) =>
      Effect.gen(function* () {
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: current,
          connectors: [connector],
        });
        const layer = makeWalletServiceLayer({
          wagmi: servingWagmi(
            makeEvmController({
              connect: () =>
                Effect.fail(
                  new WalletConnectionError({
                    operation: "connect",
                    cause: new ConnectorAlreadyConnectedError(),
                  })
                ),
            }),
            {
              current: SubscriptionRef.get(core),
              states: SubscriptionRef.changes(core),
            }
          ),
        });
        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const modal = yield* WalletModal;
          yield* modal.openConnect;
          yield* wallet.connect({ connector });
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Idle" });
          expect(yield* modal.connectOpen.current).toBe(false);
          expect(yield* modal.chainOpen.current).toBe(offersSwitch);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "starts a reopened connect dialog without the previous failure",
    () =>
      Effect.gen(function* () {
        const layer = makeConnectingLayer(() =>
          Effect.fail(
            new WalletConnectionError({
              operation: "connect",
              cause: new Error("RPC unavailable"),
            })
          )
        );
        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const modal = yield* WalletModal;
          yield* modal.openConnect;
          yield* wallet.connect({ connector: anyConnector("wallet") });
          expect((yield* wallet.connectionAttempt)._tag).toBe("Failed");
          yield* modal.connectOpen.set(false);
          yield* modal.openConnect;
          expect((yield* wallet.connectionAttempt)._tag).toBe("Idle");
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect(
    "permits a new ecosystem attempt before the abandoned provider settles",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const interrupted = yield* Deferred.make<void>();
        const connect = vi.fn((input: { connector: { uid: string } }) =>
          input.connector.uid === "first"
            ? Deferred.succeed(started, undefined).pipe(
                Effect.andThen(Effect.never),
                Effect.onInterrupt(() =>
                  Deferred.succeed(interrupted, undefined).pipe(Effect.asVoid)
                ),
                Effect.as({ accounts: [], chainId: 1 })
              )
            : Effect.fail(
                new WalletConnectionError({
                  operation: "connect",
                  cause: new Error("Second ecosystem unavailable"),
                })
              )
        );
        const layer = makeConnectingLayer(connect);
        yield* Effect.gen(function* () {
          const wallet = yield* WalletService;
          const modal = yield* WalletModal;
          yield* modal.openConnect;
          const first = yield* wallet
            .connect({ connector: anyConnector("first") })
            .pipe(Effect.forkChild({ startImmediately: true }));
          yield* Deferred.await(started);
          // Back and ecosystem selection keep the logical picker open but start
          // a new opening, so they interrupt just like an explicit close.
          yield* modal.connectOpen.set(true);
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Idle" });
          yield* wallet.connect({ connector: anyConnector("second") });
          yield* Deferred.await(interrupted);
          expect(Exit.hasInterrupts(yield* Fiber.await(first))).toBe(true);
          expect(connect).toHaveBeenCalledTimes(2);
          expect(yield* wallet.connectionAttempt).toEqual({ _tag: "Failed" });
          expect(yield* modal.connectOpen.current).toBe(true);
        }).pipe(Effect.provide(layer));
      })
  );

  it.effect("starts enabled networks and the deep-linked yield together", () =>
    Effect.gen(function* () {
      const opportunity = yieldApiYieldFixture();
      const started = new Set<string>();
      const first = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const hold = (request: string) =>
        Effect.gen(function* () {
          started.add(request);
          yield* Deferred.succeed(first, undefined);
          yield* Deferred.await(release);
        });
      const controller = makeEvmController({});
      const layer = makeWalletServiceLayer({
        href: `https://widget.test/?yieldId=${opportunity.id}`,
        enabledNetworks: hold("networks").pipe(
          Effect.as(new Set<WalletNetwork>(["ethereum"]))
        ),
        getOpportunity: (id) => hold(id).pipe(Effect.as(opportunity)),
        wagmi: servingWagmi(controller, observeConfig(controller.wagmiConfig)),
      });

      const acquisition = yield* Effect.forkChild(
        Effect.scoped(WalletService.pipe(Effect.provide(layer)))
      );
      yield* Effect.gen(function* () {
        yield* Deferred.await(first);
        yield* TestClock.adjust(0);
        expect(started).toEqual(new Set(["networks", opportunity.id]));
      }).pipe(Effect.ensuring(Deferred.succeed(release, undefined)));
      yield* Fiber.join(acquisition);
    })
  );

  it.effect("blocks until bootstrap and initial connection finish", () =>
    Effect.gen(function* () {
      const buildStarted = yield* Deferred.make<void>();
      const buildRelease = yield* Deferred.make<void>();
      const initializeStarted = yield* Deferred.make<void>();
      const initializeRelease = yield* Deferred.make<void>();
      const acquired = yield* Deferred.make<WalletService["Service"]>();
      const releaseScope = yield* Deferred.make<void>();
      const wagmiConfig = makeDefaultConfig();
      const controller = makeWalletTestController({
        actions: {},
        queryParamsInitChainId: undefined,
        wagmiConfig,
      });
      const layer = makeWalletServiceLayer({
        wagmi: {
          buildConfig: () =>
            Effect.gen(function* () {
              yield* Deferred.succeed(buildStarted, undefined);
              yield* Deferred.await(buildRelease);
              return controller;
            }),
          initialize: () =>
            Effect.gen(function* () {
              yield* Deferred.succeed(initializeStarted, undefined);
              yield* Deferred.await(initializeRelease);
              return Effect.void;
            }),
          observeCore: () => Effect.succeed(observeConfig(wagmiConfig)),
        },
      });

      const fiber = yield* Effect.forkChild(
        Effect.scoped(
          Effect.gen(function* () {
            const wallet = yield* WalletService;
            yield* Deferred.succeed(acquired, wallet);
            yield* Deferred.await(releaseScope);
          }).pipe(Effect.provide(layer))
        )
      );

      yield* Deferred.await(buildStarted);
      expect(Option.isNone(yield* Deferred.poll(acquired))).toBe(true);
      yield* Deferred.succeed(buildRelease, undefined);
      yield* Deferred.await(initializeStarted);
      expect(Option.isNone(yield* Deferred.poll(acquired))).toBe(true);
      yield* Deferred.succeed(initializeRelease, undefined);

      const wallet = yield* Deferred.await(acquired);
      const state = yield* wallet.state;
      expect(wallet.getEvmChain(mainnet.id)?.id).toBe(mainnet.id);
      expect(wallet.getEvmChain(optimism.id)).toBeUndefined();
      expect((yield* wallet.getEvmClient(mainnet.id)).chain.id).toBe(
        mainnet.id
      );
      expect(state.connection.status).toBe("disconnected");
      expect(state.ledger).toEqual({
        accounts: [],
        currentAccountId: undefined,
        disabledChains: [],
      });

      yield* Deferred.succeed(releaseScope, undefined);
      yield* Fiber.join(fiber);
    })
  );

  it.effect("is up before its prompts, which end with it", () =>
    Effect.gen(function* () {
      const asked = yield* Deferred.make<void>();
      const ended = yield* Deferred.make<void>();
      const wagmiConfig = makeDefaultConfig();
      const layer = makeWalletServiceLayer({
        wagmi: {
          ...servingWagmi(
            makeWalletTestController({ actions: {}, wagmiConfig }),
            observeConfig(wagmiConfig)
          ),
          initialize: () =>
            Effect.succeed(
              Deferred.succeed(asked, undefined).pipe(
                Effect.andThen(Effect.never),
                Effect.onInterrupt(() => Deferred.succeed(ended, undefined))
              )
            ),
        },
      });

      yield* Effect.scoped(
        Effect.gen(function* () {
          const wallet = yield* WalletService;
          yield* Deferred.await(asked);
          expect((yield* wallet.state).connection.status).toBe("disconnected");
        }).pipe(Effect.provide(layer))
      );
      yield* Deferred.await(ended);
    })
  );

  it.effect(
    "builds and initializes the wallet config once from bootstrap inputs",
    () =>
      Effect.gen(function* () {
        const wagmiConfig = makeDefaultConfig();
        const controller = makeWalletTestController({
          actions: {},
          queryParamsInitChainId: undefined,
          wagmiConfig,
        });
        const builds: unknown[] = [];
        const initializations: unknown[] = [];
        const layer = makeWalletServiceLayer({
          wagmi: {
            buildConfig: (input) =>
              Effect.sync(() => {
                builds.push(input);
                return controller;
              }),
            initialize: (input) =>
              Effect.sync(() => {
                initializations.push(input);
                return Effect.void;
              }),
            observeCore: () => Effect.succeed(observeConfig(wagmiConfig)),
          },
        });

        yield* Effect.scoped(WalletService.pipe(Effect.provide(layer)));

        expect(builds).toHaveLength(1);
        expect(builds[0]).toMatchObject({
          disableInjectedProviderDiscovery: true,
          enabledNetworks: new Set(["ethereum"]),
          queryParams: { network: "ethereum" },
        });
        expect(initializations).toEqual([
          expect.objectContaining({ wagmiConfig }),
        ]);
      })
  );

  it.effect("captures an injected Wallet List as fixed wallet topology", () =>
    Effect.gen(function* () {
      const walletListFactory: WalletListFactory = vi.fn(() => []);
      const buildInputs: Array<
        Parameters<WagmiPlatformService["buildConfig"]>[0]
      > = [];
      const solana = countingSolanaPlatform();
      const wagmiConfig = makeDefaultConfig();
      const controller = makeWalletTestController({
        actions: {},
        queryParamsInitChainId: undefined,
        wagmiConfig,
      });
      const layer = makeWalletServiceLayer({
        connectorSource: WalletConnectorSource.layer(walletListFactory),
        enabledNetworks: Effect.succeed(
          new Set<WalletNetwork>(["ethereum", "solana"])
        ),
        solana: solana.platform,
        wagmi: {
          buildConfig: (input) =>
            Effect.sync(() => {
              buildInputs.push(input);
              return controller;
            }),
          initialize: () => Effect.succeed(Effect.void),
          observeCore: () => Effect.succeed(observeConfig(wagmiConfig)),
        },
      });

      yield* Effect.scoped(WalletService.pipe(Effect.provide(layer)));

      expect(solana.made).not.toHaveBeenCalled();
      expect(buildInputs).toEqual([
        expect.objectContaining({ walletListFactory }),
      ]);
    })
  );

  it.effect.each([
    { name: "Solana disabled", networks: ["ethereum"], runtimes: 0 },
    {
      name: "Solana enabled",
      networks: ["ethereum", "solana"],
      runtimes: 1,
    },
  ] as const)(
    "makes a Solana runtime only for ecosystem Solana wallets ($name)",
    ({ networks, runtimes }) =>
      Effect.gen(function* () {
        const solana = countingSolanaPlatform();
        const wagmiConfig = makeDefaultConfig();
        const layer = makeWalletServiceLayer({
          enabledNetworks: Effect.succeed(new Set<WalletNetwork>(networks)),
          solana: solana.platform,
          wagmi: {
            buildConfig: () =>
              Effect.succeed(
                makeWalletTestController({
                  actions: {},
                  queryParamsInitChainId: undefined,
                  wagmiConfig,
                })
              ),
            initialize: () => Effect.succeed(Effect.void),
            observeCore: () => Effect.succeed(observeConfig(wagmiConfig)),
          },
        });

        yield* Effect.scoped(WalletService.pipe(Effect.provide(layer)));

        expect(solana.made).toHaveBeenCalledTimes(runtimes);
      })
  );

  it.effect("loads Solana's wallets beside the other families'", () =>
    Effect.gen(function* () {
      const building = yield* Deferred.make<void>();
      const wagmiConfig = makeDefaultConfig();
      const layer = makeWalletServiceLayer({
        enabledNetworks: Effect.succeed(new Set<WalletNetwork>(["solana"])),
        solana: SolanaPlatform.of({
          // Never ready if the config waited for it.
          makeRuntime: Deferred.await(building).pipe(
            Effect.andThen(emptySolanaPlatform.makeRuntime)
          ),
        }),
        wagmi: {
          ...servingWagmi(
            makeWalletTestController({ actions: {}, wagmiConfig }),
            observeConfig(wagmiConfig)
          ),
          buildConfig: ({ solana }) =>
            Deferred.succeed(building, undefined).pipe(
              Effect.andThen(solana ?? Effect.die("No Solana wallets")),
              Effect.orDie,
              Effect.as(makeWalletTestController({ actions: {}, wagmiConfig }))
            ),
        },
      });

      yield* Effect.scoped(WalletService.pipe(Effect.provide(layer)));
    })
  );

  it.effect(
    "fails acquisition with the bootstrap stage and never exposes a service",
    () =>
      Effect.gen(function* () {
        const cause = new Error("configuration failed");
        const layer = makeWalletServiceLayer({
          wagmi: {
            buildConfig: () => Effect.fail({ cause } as never),
            initialize: () => Effect.succeed(Effect.void),
            observeCore: () => Effect.die("must not observe"),
          },
        });

        const failure = yield* Effect.scoped(
          WalletService.pipe(Effect.provide(layer), Effect.flip)
        );

        expect(failure).toBeInstanceOf(WalletBootstrapError);
        expect(failure).toMatchObject({ stage: "wagmi-config" });
        expect((failure as WalletBootstrapError).cause).toEqual({ cause });
      })
  );

  it.effect("fails acquisition when the enabled networks can't be read", () =>
    Effect.gen(function* () {
      const cause = new Error("enabled networks unavailable");
      const layer = makeWalletServiceLayer({
        enabledNetworks: Effect.fail(
          new WalletBootstrapSourceReadError({ cause })
        ),
        wagmi: {
          buildConfig: () => Effect.die("must not build"),
          initialize: () => Effect.succeed(Effect.void),
          observeCore: () => Effect.die("must not observe"),
        },
      });

      const failure = yield* Effect.scoped(
        WalletService.pipe(Effect.provide(layer), Effect.flip)
      );

      expect(failure).toMatchObject({
        _tag: "WalletBootstrapError",
        stage: "enabled-networks",
      });
      expect((failure as WalletBootstrapError).cause).toEqual(
        new WalletBootstrapSourceReadError({ cause })
      );
    })
  );
});

// ---------------------------------------------------------------------------
// Logout
// ---------------------------------------------------------------------------

const makeLogoutLayer = ({
  cleanup,
  close,
  config = makeDefaultConfig(),
  disconnect,
}: {
  readonly cleanup: Effect.Effect<void, WalletStorageCleanupError>;
  readonly close: Effect.Effect<void>;
  readonly config?: Config;
  readonly disconnect: Effect.Effect<void>;
}) =>
  makeWalletServiceLayer({
    modal: Layer.succeed(WalletModal, stubWalletModal({ closeChain: close })),
    storageCleanup: Layer.succeed(WalletStorageCleanup, {
      clearOwnedStorage: cleanup,
    }),
    wagmi: servingWagmi(
      makeEvmController({ disconnect: () => disconnect }, config),
      {
        current: Effect.succeed({
          connection: connection(),
          connectors: [connector],
        }),
        states: Stream.never,
      }
    ),
  });

const showConnected = (config: Config, connected: Connector) =>
  config.setState((state) => ({
    ...state,
    connections: new Map([
      [
        connected.uid,
        { accounts: [ownerAddress], chainId: mainnet.id, connector: connected },
      ],
    ]),
    current: connected.uid,
    status: "connected",
  }));

const showDisconnected = (config: Config) =>
  config.setState((state) => ({
    ...state,
    connections: new Map(),
    current: null,
    status: "disconnected",
  }));

const runLogout = (layer: ReturnType<typeof makeLogoutLayer>) =>
  Effect.scoped(
    WalletService.use((wallet) => wallet.logout).pipe(Effect.provide(layer))
  );

describe("WalletService logout", () => {
  it.effect("disconnects, awaits owned cleanup, then closes the modal", () =>
    Effect.gen(function* () {
      const events: string[] = [];
      yield* runLogout(
        makeLogoutLayer({
          cleanup: Effect.sync(() => events.push("cleanup")).pipe(
            Effect.asVoid
          ),
          close: Effect.sync(() => events.push("close")).pipe(Effect.asVoid),
          disconnect: Effect.sync(() => events.push("disconnect")).pipe(
            Effect.asVoid
          ),
        })
      );

      expect(events).toEqual(["disconnect", "cleanup", "close"]);
    })
  );

  it.effect("ends even when the widget's storage cannot be cleared", () =>
    Effect.gen(function* () {
      const close = vi.fn();
      yield* runLogout(
        makeLogoutLayer({
          cleanup: Effect.fail(
            new WalletStorageCleanupError({ cause: new Error("blocked") })
          ),
          close: Effect.sync(close),
          disconnect: Effect.void,
        })
      );

      expect(close).toHaveBeenCalledOnce();
    })
  );

  it.effect("runs to its end when the view that asked for it goes", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const cleanup = vi.fn();
      const layer = makeLogoutLayer({
        cleanup: Effect.sync(cleanup),
        close: Effect.void,
        disconnect: Deferred.succeed(started, undefined).pipe(
          Effect.andThen(Deferred.await(release))
        ),
      });
      yield* Effect.gen(function* () {
        const wallet = yield* WalletService;
        const view = yield* Effect.forkChild(wallet.logout);
        yield* Deferred.await(started);
        const gone = yield* Effect.forkChild(Fiber.interrupt(view));
        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(gone);
        expect(cleanup).toHaveBeenCalledOnce();
      }).pipe(Effect.scoped, Effect.provide(layer));
    })
  );

  it.effect.each([
    {
      newer: "connected",
      connect: (config: Config) => showConnected(config, connector),
    },
    {
      newer: "is connecting",
      connect: (config: Config) =>
        config.setState((state) => ({ ...state, status: "connecting" })),
    },
  ])(
    "leaves storage and dialogs to a wallet that $newer meanwhile",
    ({ connect }) =>
      Effect.gen(function* () {
        const config = makeDefaultConfig();
        const cleanup = vi.fn();
        const close = vi.fn();
        yield* runLogout(
          makeLogoutLayer({
            cleanup: Effect.sync(cleanup),
            close: Effect.sync(close),
            config,
            disconnect: Effect.sync(() => connect(config)),
          })
        );

        expect(cleanup).not.toHaveBeenCalled();
        expect(close).not.toHaveBeenCalled();
      })
  );

  it.effect("disconnects a wallet connected during a slow logout", () =>
    Effect.gen(function* () {
      const config = makeDefaultConfig();
      showConnected(config, connector);
      const started = yield* Deferred.make<void>();
      const answer = yield* Deferred.make<void>();
      const disconnected: Array<string | null> = [];
      const layer = makeLogoutLayer({
        cleanup: Effect.void,
        close: Effect.void,
        config,
        disconnect: Effect.gen(function* () {
          yield* Effect.yieldNow;
          disconnected.push(config.state.current);
          showDisconnected(config);
          if (disconnected.length > 1) return;
          yield* Deferred.succeed(started, undefined);
          yield* Deferred.await(answer);
        }),
      });

      yield* Effect.gen(function* () {
        const wallet = yield* WalletService;
        const slow = yield* Effect.forkChild(wallet.logout);
        yield* Deferred.await(started);

        // The same wallet, connected again, is a new connection.
        showConnected(config, connector);
        const next = yield* Effect.forkChild(wallet.logout);
        yield* Effect.repeat(Effect.yieldNow, { times: 20 });
        expect(disconnected).toEqual([connector.uid, connector.uid]);
        expect(config.state.current).toBeNull();

        yield* Deferred.succeed(answer, undefined);
        yield* Fiber.join(slow);
        yield* Fiber.join(next);
      }).pipe(Effect.scoped, Effect.provide(layer));
    })
  );

  it.effect("shares concurrent calls and permits a later one", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      // Yield before signalling: Effect 4.0.2's cachedWithTTL starts the shared
      // run synchronously, so a caller resumed re-entrantly from inside that
      // start would join a run whose fiber is not yet assigned.
      const disconnect = vi.fn(() =>
        Effect.yieldNow.pipe(
          Effect.andThen(Deferred.succeed(started, undefined)),
          Effect.andThen(Deferred.await(release))
        )
      );
      const close = vi.fn();
      const layer = makeLogoutLayer({
        cleanup: Effect.void,
        close: Effect.sync(close),
        disconnect: Effect.suspend(disconnect),
      });

      yield* Effect.gen(function* () {
        const wallet = yield* WalletService;
        const first = yield* Effect.forkChild(wallet.logout);
        yield* Deferred.await(started);
        const second = yield* wallet.logout.pipe(
          Effect.forkChild({ startImmediately: true })
        );
        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(first);
        yield* Fiber.join(second);
        expect(disconnect).toHaveBeenCalledOnce();

        yield* wallet.logout;
      }).pipe(Effect.scoped, Effect.provide(layer));

      expect(disconnect).toHaveBeenCalledTimes(2);
      expect(close).toHaveBeenCalledTimes(2);
    })
  );
});
