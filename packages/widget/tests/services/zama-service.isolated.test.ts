import { describe, expect, it } from "@effect/vitest";
import {
  Effect,
  Exit,
  Fiber,
  HashMap,
  Layer,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect";
import { createClient, custom, decodeFunctionData, erc20Abi } from "viem";
import { sepolia } from "viem/chains";
import { vi } from "vitest";

import { ConfidentialHandle } from "../../src/domain/earn/balance.ts";
import { ConfidentialTokenBalanceKey } from "../../src/domain/earn/confidential-balance.ts";
import type { ConfidentialPreparation } from "../../src/domain/earn/confidential-vault.ts";
import type { ConfidentialConversion } from "../../src/domain/earn/confidential.ts";
import {
  WalletAddress,
  WalletSignature,
} from "../../src/domain/identity/identifiers.ts";
import { EvmChainIds } from "../../src/domain/wallet/chain-ids.ts";
import {
  WalletScopeKey,
  walletScopeOwnerKey,
} from "../../src/domain/wallet/wallet-scope.ts";
import type { WidgetDomainEvent } from "../../src/services/events/widget-domain-events.ts";
import type { NormalizedWalletState } from "../../src/services/wallet/wallet-state.ts";
import { RevealedBalances } from "../../src/services/zama/revealed-balances.ts";
import { ZamaService } from "../../src/services/zama/zama-service.ts";
import {
  confidentialFixture,
  confidentialYieldFixture,
} from "../fixtures/index.ts";
import { makeConnectedWalletState } from "../fixtures/wallet-state.ts";
import { makeTestWallet } from "../support/services/wallet-service.ts";
import { makeTestDomainEvents } from "../support/transaction-workflow-test-kit.ts";
import { widgetConfigLayer } from "../support/widget-config.ts";

const sdk = vi.hoisted(() => ({
  balanceOf: vi.fn(),
  configs: [] as Array<{
    readonly chains: ReadonlyArray<{
      readonly auth?: unknown;
      readonly network?: unknown;
      readonly relayerUrl?: string;
    }>;
    readonly signer: { signTypedData: (data: unknown) => Promise<string> };
    readonly storage: {
      get: (key: string) => Promise<unknown>;
      set: (key: string, value: unknown) => Promise<void>;
    };
  }>,
  decryptPublicValues: vi.fn(),
  decryptValues: vi.fn(),
  encrypt: vi.fn(),
  loadEncryptWorker: vi.fn(),
  terminate: vi.fn(),
}));

const clientConfigs = vi.hoisted(
  () => [] as Array<{ readonly chain?: { readonly id: number } }>
);
const client = vi.hoisted(() => ({
  /** The owner's code; none for an account of its own. */
  getCode: vi.fn(async (): Promise<string | undefined> => undefined),
  readContract: vi.fn(),
}));

vi.mock("viem", async (importOriginal) => ({
  ...(await importOriginal<typeof import("viem")>()),
  createPublicClient: (config: (typeof clientConfigs)[number]) => {
    clientConfigs.push(config);
    return client;
  },
}));
vi.mock("@zama-fhe/sdk/chains", () => ({
  chains: { 11155111: { id: 11155111, network: "https://rpc.test" } },
}));
vi.mock("@zama-fhe/sdk/web", () => ({ web: () => ({ type: "web" }) }));
// Probes the page's origin, which Node does not have.
vi.mock("../../src/services/zama/encrypt-worker.ts", () => ({
  loadEncryptWorker: () =>
    Effect.sync(() => {
      sdk.loadEncryptWorker();
      return "encrypt.worker.js";
    }),
}));
vi.mock("@zama-fhe/sdk/viem", () => ({
  ViemProvider: class {},
}));
vi.mock("@zama-fhe/sdk", () => ({
  BaseSigner: class {},
  createConfig: (config: unknown) => config,
  MemoryStorage: class {
    #items = new Map<string, unknown>();
    async get(key: string) {
      return this.#items.get(key) ?? null;
    }
    async set(key: string, value: unknown) {
      this.#items.set(key, value);
    }
  },
  ZamaSDK: class {
    decryption;
    encrypt = sdk.encrypt;
    #config;
    constructor(config: (typeof sdk.configs)[number]) {
      this.#config = config;
      sdk.configs.push(config);
      this.decryption = {
        decryptPublicValues: sdk.decryptPublicValues,
        decryptValues: (inputs: unknown) => sdk.decryptValues(inputs, config),
      };
    }
    createToken() {
      return {
        balanceOf: (address: unknown) => sdk.balanceOf(address, this.#config),
      };
    }
    terminate = sdk.terminate;
  },
}));

const owner = Schema.decodeSync(WalletAddress)(
  "0x1234567890123456789012345678901234567890"
);
const { cUsdc, router, usdc } = confidentialFixture;
const conversion = {
  chainId: EvmChainIds.EthereumSepolia,
  underlying: usdc.address,
  wrapper: cUsdc.address,
} satisfies ConfidentialConversion;

// The SDK returns 32-byte hex handles.
const amountHandle = `0x${"01".repeat(32)}`;
const legHandles = [`0x${"02".repeat(32)}`, `0x${"03".repeat(32)}`];

const revealedHandle = Schema.decodeSync(ConfidentialHandle)(
  `0x${"cd".repeat(32)}`
);
const permitHandle = Schema.decodeSync(ConfidentialHandle)(
  `0x${"ab".repeat(32)}`
);

const scope = new WalletScopeKey({
  address: owner,
  network: "ethereum-sepolia",
});

const otherScope = new WalletScopeKey({
  address: Schema.decodeSync(WalletAddress)(
    "0x0000000000000000000000000000000000000001"
  ),
  network: "ethereum-sepolia",
});

const permit = {
  domain: { chainId: 11155111n, name: "Decryption", version: "1" },
  message: { publicKey: "0x00" },
  primaryType: "UserDecryptRequestVerification",
  types: {
    UserDecryptRequestVerification: [{ name: "publicKey", type: "bytes" }],
  },
};

type SdkConfig = (typeof sdk.configs)[number];

/** Signs a permit unless the SDK's storage holds one, as the SDK does. */
const permitFor = async (
  signer: SdkConfig["signer"],
  storage: SdkConfig["storage"]
) => {
  if (await storage.get("permit")) return;
  await storage.set("permit", await signer.signTypedData(permit));
};

const makeLayer = Effect.fn("makeZamaTestLayer")(function* (options: {
  readonly apiKey?: string;
  readonly canSignPermit?: boolean;
  readonly state?: SubscriptionRef.SubscriptionRef<NormalizedWalletState>;
  readonly request?: (args: unknown) => Promise<unknown>;
  readonly signPermit?: (input: unknown) => Effect.Effect<WalletSignature>;
}) {
  const rpc = options.request
    ? createClient({
        chain: sepolia,
        transport: custom({ request: options.request }),
      })
    : undefined;
  const wallet = yield* makeTestWallet({
    canSignPermit: Effect.succeed(options.canSignPermit ?? true),
    state:
      options.state ??
      (yield* SubscriptionRef.make<NormalizedWalletState>(
        makeConnectedWalletState(scope)
      )),
    getEvmChain: (chainId) =>
      rpc?.chain.id === chainId ? rpc.chain : undefined,
    ...(rpc ? { getEvmClient: () => Effect.succeed(rpc) } : {}),
    ...(options.signPermit ? { signPermit: options.signPermit } : {}),
  });
  const events = yield* makeTestDomainEvents();
  const dependencies = Layer.mergeAll(
    wallet.layer,
    events.layer,
    RevealedBalances.layer,
    widgetConfigLayer({
      apiKey: options.apiKey ?? "test",
      yieldsApiUrl: "https://api.example.test/",
    })
  );
  return {
    events: events.service,
    layer: Layer.merge(
      dependencies,
      ZamaService.layer.pipe(Layer.provide(dependencies))
    ),
  };
});

const planConversion = (readAllowance: () => Promise<bigint>) =>
  Effect.gen(function* () {
    client.readContract.mockImplementationOnce(readAllowance);
    const { layer } = yield* makeLayer({});
    const planned = yield* ZamaService.use((zama) =>
      zama.planConversion({
        amount: 5_000_000n,
        conversion,
        network: "ethereum-sepolia",
        owner,
      })
    ).pipe(Effect.provide(layer));

    return planned.map((transaction) => ({
      args:
        transaction.type === "WRAP"
          ? null
          : decodeFunctionData({ abi: erc20Abi, data: transaction.data }).args,
      to: transaction.to,
      type: transaction.type,
    }));
  });

const depositPreparation = (
  pick: "asset" | "underlying"
): Extract<ConfidentialPreparation, { readonly _tag: "Encrypt" }> => {
  const yieldDto = confidentialYieldFixture();
  const token = pick === "asset" ? yieldDto.inputTokens[0]! : yieldDto.token;
  return {
    _tag: "Encrypt",
    amount: 5_000_000n,
    assetAddress: cUsdc.address,
    balance: pick === "asset" ? { chainId: 11155111, token } : null,
    command: {
      address: owner,
      arguments: {
        amount: "5",
        ...(token.address === undefined ? {} : { inputToken: token.address }),
      },
      yieldId: yieldDto.id,
    },
    conversion: pick === "asset" ? null : conversion,
    instant: false,
    intent: "enter",
    requiresPermitSigner: true,
    yieldDto,
  };
};

const encryptAs = (handles: ReadonlyArray<string>, inputProof: string) =>
  Promise.resolve({ encryptedValues: handles, inputProof });

describe("ZamaService", () => {
  it.effect("plans only a wrap when the allowance already covers it", () =>
    Effect.gen(function* () {
      const planned = yield* planConversion(async () => 10_000_000n);

      expect(planned).toEqual([
        { args: null, to: cUsdc.address, type: "WRAP" },
      ]);
    })
  );

  it.effect("plans an approve first when the allowance is short", () =>
    Effect.gen(function* () {
      const planned = yield* planConversion(async () => 0n);

      expect(planned).toEqual([
        {
          args: [cUsdc.address, 5_000_000n],
          to: usdc.address,
          type: "APPROVAL",
        },
        { args: null, to: cUsdc.address, type: "WRAP" },
      ]);
    })
  );

  it.effect("plans an allowance reset when a partial allowance is left", () =>
    Effect.gen(function* () {
      const planned = yield* planConversion(async () => 1_000_000n);

      expect(planned.map(({ args, type }) => [type, args])).toEqual([
        ["RESET_APPROVAL", [cUsdc.address, 0n]],
        ["APPROVAL", [cUsdc.address, 5_000_000n]],
        ["WRAP", null],
      ]);
    })
  );

  it.effect("resets an allowance it cannot read before approving", () =>
    Effect.gen(function* () {
      const planned = yield* planConversion(() =>
        Promise.reject(new Error("rpc down"))
      );

      expect(planned.map(({ type }) => type)).toEqual([
        "RESET_APPROVAL",
        "APPROVAL",
        "WRAP",
      ]);
    })
  );

  it.effect(
    "encrypts a cUSDC deposit's amount and its zero-padded legs into the request without revealing its balance",
    () =>
      Effect.gen(function* () {
        sdk.encrypt
          .mockImplementationOnce(() => encryptAs([amountHandle], "0xap"))
          .mockImplementationOnce(() => encryptAs(legHandles, "0xlp"));
        const { layer } = yield* makeLayer({});

        const command = yield* ZamaService.use((zama) =>
          zama.encryptCommand(depositPreparation("asset"))
        ).pipe(Effect.provide(layer));

        expect(sdk.balanceOf).not.toHaveBeenCalled();

        expect(
          sdk.encrypt.mock.calls.map(([input]) => [
            input.contractAddress,
            input.values.map(({ value }: { value: bigint }) => value),
          ])
        ).toEqual([
          [cUsdc.address, [5_000_000n]],
          [router, [0n, 5_000_000n]],
        ]);
        expect(command.arguments).toEqual({
          encryptedAmount: amountHandle,
          encryptedAmountProof: "0xap",
          encryptedLegAmounts: legHandles,
          encryptedLegProof: "0xlp",
          inputToken: cUsdc.address,
        });
      })
  );

  it.effect("encrypts the wrapped amount of an underlying deposit", () =>
    Effect.gen(function* () {
      client.readContract.mockResolvedValueOnce(2n);
      sdk.encrypt.mockImplementation(() => encryptAs([amountHandle], "0xp"));
      const { layer } = yield* makeLayer({});

      yield* ZamaService.use((zama) =>
        zama.encryptCommand(depositPreparation("underlying"))
      ).pipe(Effect.provide(layer));

      expect(
        sdk.encrypt.mock.calls.map(([input]) =>
          input.values.map(({ value }: { value: bigint }) => value)
        )
      ).toEqual([[2_500_000n], [0n, 2_500_000n]]);
      sdk.encrypt.mockReset();
    })
  );

  it.effect("refuses an underlying deposit that would wrap to nothing", () =>
    Effect.gen(function* () {
      client.readContract.mockResolvedValueOnce(100n);
      sdk.encrypt.mockReset();
      sdk.encrypt.mockImplementation(() => encryptAs([amountHandle], "0xp"));
      const { layer } = yield* makeLayer({});

      const error = yield* ZamaService.use((zama) =>
        zama.encryptCommand({
          ...depositPreparation("underlying"),
          amount: 50n,
        })
      ).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toMatchObject({ retryable: false });
      expect(sdk.encrypt).not.toHaveBeenCalled();
      sdk.encrypt.mockReset();
    })
  );

  it.effect("rejects a cUSDC deposit above the hidden balance", () =>
    Effect.gen(function* () {
      sdk.balanceOf.mockResolvedValueOnce(4_999_999n);
      const { layer } = yield* makeLayer({});

      const error = yield* ZamaService.use((zama) =>
        zama.checkConfidentialBalance(depositPreparation("asset"))
      ).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toMatchObject({ retryable: false });
      expect(sdk.balanceOf).toHaveBeenCalledTimes(1);
      sdk.balanceOf.mockReset();
    })
  );

  it.effect.each([
    { change: "fell", current: 4_999_999n, fits: false, revealed: 9_000_000n },
    { change: "rose", current: 9_000_000n, fits: true, revealed: 4_999_999n },
  ])(
    "checks a deposit against the current balance when it $change since it was revealed, without another permit",
    ({ current, fits, revealed }) =>
      Effect.gen(function* () {
        const signPermit = vi.fn(() =>
          Effect.succeed(WalletSignature.make("0x5167"))
        );
        const balance = { now: revealed };
        sdk.balanceOf.mockImplementation(
          async (_owner: unknown, { signer, storage }: SdkConfig) => {
            await permitFor(signer, storage);
            return balance.now;
          }
        );
        const { layer } = yield* makeLayer({ signPermit });
        const preparation = depositPreparation("asset");
        const token = preparation.balance!.token;

        const { checked, shown } = yield* Effect.gen(function* () {
          const zama = yield* ZamaService;
          yield* zama.revealTokenBalance({ chainId: 11155111, owner, token });
          balance.now = current;
          return {
            checked: yield* Effect.exit(
              zama.checkConfidentialBalance(preparation)
            ),
            shown: (yield* (yield* RevealedBalances).current).tokenBalances,
          };
        }).pipe(Effect.provide(layer));

        expect(Exit.isSuccess(checked)).toBe(fits);
        expect(
          HashMap.getUnsafe(
            shown,
            new ConfidentialTokenBalanceKey({ owner, token })
          )
        ).toBe(current);
        expect(signPermit).toHaveBeenCalledTimes(1);
        sdk.balanceOf.mockReset();
      })
  );

  it.effect("rejects a deposit the wallet could never reveal again", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeLayer({ canSignPermit: false });

      const error = yield* ZamaService.use((zama) =>
        zama.encryptCommand(depositPreparation("asset"))
      ).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toMatchObject({
        message: "This wallet cannot reveal confidential balances.",
        retryable: false,
      });
    })
  );

  it.effect("rejects a contract account's deposit before encrypting it", () =>
    Effect.gen(function* () {
      client.getCode.mockResolvedValueOnce("0x6080604052");
      sdk.encrypt.mockClear();
      const { layer } = yield* makeLayer({});

      const error = yield* ZamaService.use((zama) =>
        zama.encryptCommand(depositPreparation("underlying"))
      ).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toMatchObject({
        message: "This wallet cannot reveal confidential balances.",
        retryable: false,
      });
      expect(client.getCode).toHaveBeenLastCalledWith({ address: owner });
      expect(sdk.encrypt).not.toHaveBeenCalled();
    })
  );

  it.effect("encrypts the deposit of an EIP-7702 delegated account", () =>
    Effect.gen(function* () {
      client.getCode.mockResolvedValueOnce(`0xef0100${"12".repeat(20)}`);
      client.readContract.mockResolvedValueOnce(2n);
      sdk.encrypt.mockImplementation(() => encryptAs([amountHandle], "0xp"));
      const { layer } = yield* makeLayer({});

      yield* ZamaService.use((zama) =>
        zama.encryptCommand(depositPreparation("underlying"))
      ).pipe(Effect.provide(layer));

      expect(sdk.encrypt).toHaveBeenCalled();
      sdk.encrypt.mockReset();
    })
  );

  it.effect("lets a deposit be retried when the owner's code is unread", () =>
    Effect.gen(function* () {
      client.getCode.mockRejectedValueOnce(new Error("rpc down"));
      const { layer } = yield* makeLayer({});

      const error = yield* ZamaService.use((zama) =>
        zama.encryptCommand(depositPreparation("underlying"))
      ).pipe(Effect.provide(layer), Effect.flip);

      expect(error).toMatchObject({ retryable: true });
    })
  );

  it.effect("withdraws an unwrap with its publicly decrypted amount", () =>
    Effect.gen(function* () {
      sdk.decryptPublicValues.mockResolvedValueOnce({
        clearValues: { [`0x${"ab".repeat(32)}`]: 7_000_000n },
        decryptionProof: "0xproof",
      });
      const { layer } = yield* makeLayer({});
      const yieldDto = confidentialYieldFixture();

      const command = yield* ZamaService.use((zama) =>
        zama.decryptCommand({
          _tag: "Decrypt",
          chainId: 11155111,
          command: {
            action: "WITHDRAW",
            address: owner,
            passthrough: "unwrap",
            yieldId: yieldDto.id,
          },
          handle: Schema.decodeSync(ConfidentialHandle)(`0x${"ab".repeat(32)}`),
        })
      ).pipe(Effect.provide(layer));

      expect(sdk.decryptPublicValues).toHaveBeenCalledWith([
        `0x${"ab".repeat(32)}`,
      ]);
      expect(command.arguments).toMatchObject({
        decryptedAmount: "7000000",
        decryptionProof: "0xproof",
      });
    })
  );

  it.effect(
    "reveals handles through the Yield API relayer proxy and the wallet-signed permit",
    () =>
      Effect.gen(function* () {
        const handle = permitHandle;
        sdk.decryptValues.mockResolvedValueOnce({ [handle]: 42n });
        const signed: Array<unknown> = [];
        const { layer } = yield* makeLayer({
          apiKey: "yield-key",
          signPermit: (input) =>
            Effect.sync(() => {
              signed.push(input);
              return WalletSignature.make("0x5167");
            }),
        });

        const { signature, values } = yield* Effect.gen(function* () {
          const zama = yield* ZamaService;
          yield* zama.revealHandles({
            chainId: 11155111,
            handles: [{ contract: cUsdc.address, handle }],
            owner,
          });
          const signer = sdk.configs.at(-1)?.signer;
          return {
            signature: yield* Effect.promise(
              () => signer?.signTypedData(permit) ?? Promise.resolve(null)
            ),
            values: yield* (yield* RevealedBalances).current,
          };
        }).pipe(Effect.provide(layer));

        expect(sdk.configs.at(-1)?.chains[0]).toMatchObject({
          auth: { __type: "ApiKeyHeader", value: "yield-key" },
          relayerUrl: "https://api.example.test/v1/zama/relayer/11155111/",
        });
        expect(values.handles.get(handle)).toBe(42n);
        expect(signature).toBe("0x5167");
        expect(signed).toEqual([
          {
            expectedOwner: { address: owner, network: "ethereum-sepolia" },
            meta: { address: owner, chainId: 11155111, contracts: [] },
            typedData: {
              ...permit,
              domain: { ...permit.domain, chainId: 11155111 },
            },
          },
        ]);
      })
  );

  it.effect(
    "gives the SDK the widget's RPC for its own reads instead of the public preset",
    () =>
      Effect.gen(function* () {
        sdk.decryptValues.mockResolvedValue({});
        const forwarded: Array<unknown> = [];
        const reveal = ZamaService.use((zama) =>
          zama.revealHandles({ chainId: 11155111, handles: [], owner })
        );

        const own = yield* makeLayer({
          request: async (args) => {
            forwarded.push(args);
            return "0xaa36a7";
          },
        });
        yield* reveal.pipe(Effect.provide(own.layer));
        const network = sdk.configs.at(-1)?.chains[0]?.network as {
          readonly request: (args: unknown) => Promise<unknown>;
        };
        yield* Effect.promise(() => network.request({ method: "eth_chainId" }));
        yield* reveal.pipe(Effect.provide((yield* makeLayer({})).layer));

        expect(forwarded).toEqual([{ method: "eth_chainId" }]);
        expect(sdk.configs.at(-1)?.chains[0]?.network).toBe("https://rpc.test");
      })
  );

  it.effect("loads the SDK again after a failed load, then keeps it", () =>
    Effect.gen(function* () {
      sdk.decryptValues.mockResolvedValue({});
      const loadViem = vi
        .fn(() => ({ ViemProvider: class {} }))
        .mockImplementationOnce(() => {
          throw new Error("chunk unavailable");
        });
      vi.resetModules();
      vi.doMock("@zama-fhe/sdk/viem", loadViem);
      const { layer } = yield* makeLayer({});

      yield* Effect.gen(function* () {
        const zama = yield* ZamaService;
        const reveal = zama.revealHandles({
          chainId: 11155111,
          handles: [],
          owner,
        });

        expect(yield* Effect.flip(reveal)).toMatchObject({
          operation: "load-sdk",
        });

        sdk.loadEncryptWorker.mockClear();
        yield* Effect.all([reveal, reveal], { concurrency: "unbounded" });
        yield* reveal;
        expect(sdk.loadEncryptWorker).toHaveBeenCalledTimes(1);
      }).pipe(Effect.provide(layer));
    })
  );

  it.effect("forgets revealed values when the wallet account changes", () =>
    Effect.gen(function* () {
      const state = yield* SubscriptionRef.make<NormalizedWalletState>(
        makeConnectedWalletState(scope)
      );
      const { layer } = yield* makeLayer({ state });

      const { after, before } = yield* Effect.gen(function* () {
        yield* ZamaService;
        const values = yield* RevealedBalances;
        yield* values.addHandles([[revealedHandle, 1n]]);
        yield* SubscriptionRef.set(state, makeConnectedWalletState(scope));
        yield* Effect.yieldNow;
        const before = yield* values.current;
        yield* SubscriptionRef.set(state, makeConnectedWalletState(otherScope));
        const after = yield* values.changes.pipe(
          Stream.filter((current) => current.handles.size === 0),
          Stream.runHead
        );
        return { after, before };
      }).pipe(Effect.provide(layer));

      expect(before.handles.get(revealedHandle)).toBe(1n);
      expect(after._tag).toBe("Some");
    })
  );

  it.effect(
    "asks for one permit per account, and for another once the user comes back to it",
    () =>
      Effect.gen(function* () {
        sdk.decryptValues.mockImplementation(
          async (_inputs: unknown, { signer, storage }: SdkConfig) => {
            await permitFor(signer, storage);
            return { [permitHandle]: 42n };
          }
        );
        const signPermit = vi.fn(() =>
          Effect.succeed(WalletSignature.make("0x5167"))
        );
        const state = yield* SubscriptionRef.make<NormalizedWalletState>(
          makeConnectedWalletState(scope)
        );
        const { layer } = yield* makeLayer({ signPermit, state });

        yield* Effect.gen(function* () {
          const zama = yield* ZamaService;
          const values = yield* RevealedBalances;
          const reveal = zama.revealHandles({
            chainId: 11155111,
            handles: [{ contract: cUsdc.address, handle: permitHandle }],
            owner,
          });
          const switchTo = (next: WalletScopeKey) =>
            SubscriptionRef.set(state, makeConnectedWalletState(next));

          yield* reveal;
          yield* values.forgetHandles;
          yield* reveal;
          expect(signPermit).toHaveBeenCalledTimes(1);

          sdk.terminate.mockClear();
          yield* switchTo(otherScope);
          yield* values.changes.pipe(
            Stream.filter(({ handles }) => handles.size === 0),
            Stream.runHead
          );
          expect(sdk.terminate).toHaveBeenCalledTimes(1);

          yield* switchTo(scope);
          yield* Effect.yieldNow;
          yield* reveal;
          expect(signPermit).toHaveBeenCalledTimes(2);
          expect((yield* values.current).handles.get(permitHandle)).toBe(42n);
        }).pipe(Effect.provide(layer));
        sdk.decryptValues.mockReset();
      })
  );

  it.effect(
    "leaves nothing revealed when the account changes while balances are being revealed",
    () =>
      Effect.gen(function* () {
        const decrypted = Promise.withResolvers<Record<string, bigint>>();
        const balance = Promise.withResolvers<bigint>();
        sdk.decryptValues.mockReturnValueOnce(decrypted.promise);
        sdk.balanceOf.mockReturnValueOnce(balance.promise);
        const state = yield* SubscriptionRef.make<NormalizedWalletState>(
          makeConnectedWalletState(scope)
        );
        const { layer } = yield* makeLayer({ state });

        const revealed = yield* Effect.gen(function* () {
          const zama = yield* ZamaService;
          const revealing = yield* Effect.all(
            [
              zama.revealHandles({
                chainId: 11155111,
                handles: [{ contract: cUsdc.address, handle: permitHandle }],
                owner,
              }),
              zama.revealTokenBalance({
                chainId: 11155111,
                owner,
                token: confidentialYieldFixture().inputTokens[0]!,
              }),
            ].map(Effect.exit),
            { concurrency: "unbounded" }
          ).pipe(Effect.forkScoped);
          yield* Effect.promise(() =>
            vi.waitFor(() => {
              expect(sdk.decryptValues).toHaveBeenCalled();
              expect(sdk.balanceOf).toHaveBeenCalled();
            })
          );

          yield* SubscriptionRef.set(
            state,
            makeConnectedWalletState(otherScope)
          );
          yield* Effect.yieldNow;
          // The reader comes back to the account before its answers do.
          yield* SubscriptionRef.set(state, makeConnectedWalletState(scope));
          yield* Effect.yieldNow;
          decrypted.resolve({ [permitHandle]: 42n });
          balance.resolve(7n);

          const exits = yield* Fiber.join(revealing);
          expect(exits.every(Exit.isFailure)).toBe(true);
          return yield* (yield* RevealedBalances).current;
        }).pipe(Effect.scoped, Effect.provide(layer));

        expect(revealed.handles.size).toBe(0);
        expect(HashMap.size(revealed.tokenBalances)).toBe(0);
        sdk.balanceOf.mockReset();
        sdk.decryptValues.mockReset();
      })
  );

  it.effect("forgets the account's revealed values when it is removed", () =>
    Effect.gen(function* () {
      sdk.decryptValues.mockResolvedValueOnce({ [permitHandle]: 42n });
      sdk.terminate.mockClear();
      const { layer } = yield* makeLayer({});

      const values = yield* Effect.gen(function* () {
        const zama = yield* ZamaService;
        yield* zama.revealHandles({
          chainId: 11155111,
          handles: [{ contract: cUsdc.address, handle: permitHandle }],
          owner,
        });
        return yield* RevealedBalances;
      }).pipe(Effect.provide(layer));

      expect(sdk.terminate).toHaveBeenCalledTimes(1);
      expect((yield* values.current).handles.size).toBe(0);
    })
  );

  it.effect.each([
    {
      _tag: "TransactionWorkflowResourcesChanged",
      owner: walletScopeOwnerKey(scope),
      workflowKind: "Yield",
    },
    {
      _tag: "ExternalRequestsChanged",
      owner: walletScopeOwnerKey(scope),
    },
  ] satisfies ReadonlyArray<WidgetDomainEvent>)(
    "forgets the owner's revealed balances on $_tag",
    (event) =>
      Effect.gen(function* () {
        const { events, layer } = yield* makeLayer({});
        const [token] = confidentialYieldFixture().inputTokens;
        const ownBalance = new ConfidentialTokenBalanceKey({
          owner,
          token: token!,
        });
        const otherBalance = new ConfidentialTokenBalanceKey({
          owner: otherScope.address,
          token: token!,
        });

        const remaining = yield* Effect.gen(function* () {
          yield* ZamaService;
          const values = yield* RevealedBalances;
          yield* values.addTokenBalance(ownBalance, 1n);
          yield* values.addTokenBalance(otherBalance, 2n);
          yield* values.addHandles([[revealedHandle, 3n]]);
          yield* Effect.yieldNow;
          yield* events.publish(event);
          return yield* values.changes.pipe(
            Stream.filter(
              (current) => !HashMap.has(current.tokenBalances, ownBalance)
            ),
            Stream.runHead
          );
        }).pipe(Effect.provide(layer));

        expect(
          remaining._tag === "Some"
            ? {
                handles: [...remaining.value.handles.keys()],
                tokenBalances: [...HashMap.keys(remaining.value.tokenBalances)],
              }
            : null
        ).toEqual({ handles: [revealedHandle], tokenBalances: [otherBalance] });
      })
  );
});
