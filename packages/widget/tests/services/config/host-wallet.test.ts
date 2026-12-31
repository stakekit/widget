import { assert, describe, it } from "@effect/vitest";
import { Effect, Equal } from "effect";

import type { ConfigurationIssue } from "../../../src/domain/host-events/contract.ts";
import { checkHostConfiguration } from "../../../src/services/config/host-configuration.ts";
import { hostWalletGuard } from "../../../src/services/config/host-wallet.ts";
import {
  canTrackExternalRequests,
  ExternalProvider,
  ExternalProviderError,
} from "../../../src/services/wallet/external-provider.ts";
import { plainConnect } from "../../support/instance-seed.ts";

const hash =
  "0x1111111111111111111111111111111111111111111111111111111111111111";

/** The host wallet's results, as the host's callbacks resolve them. */
class HostWallet {
  // A private field: the wallet's methods must run on the host's object.
  readonly #sent: unknown;
  readonly #signed: unknown;
  switched: Array<number> = [];

  constructor(sent: unknown, signed: unknown) {
    this.#sent = sent;
    this.#signed = signed;
  }

  async sendTransaction() {
    return this.#sent;
  }

  async signMessage() {
    return this.#signed;
  }

  async switchChain(chainId: number) {
    this.switched.push(chainId);
  }
}

/** The widget's adapter over the host wallet, guarded as the element guards it. */
const adapterOver = (wallet: object, host: object = {}) => {
  const issues: Array<ConfigurationIssue> = [];
  const check = checkHostConfiguration(
    {
      ...host,
      apiKey: "key",
      externalProviders: {
        type: "generic",
        currentAddress: "0x0000000000000000000000000000000000000001",
        provider: wallet,
      },
    },
    undefined,
    plainConnect
  );
  if (check._tag !== "Accepted") throw new Error("expected Accepted");
  const guard = hostWalletGuard((issue) => issues.push(issue));
  const { externalProviders } = guard(check.configuration);
  if (externalProviders === undefined) throw new Error("expected a provider");
  return {
    issues,
    guard,
    configuration: check.configuration,
    externalProviders,
    adapter: new ExternalProvider({ current: externalProviders }),
  };
};

const tx = {} as Parameters<ExternalProvider["sendTransaction"]>[0];
const meta = {} as Parameters<ExternalProvider["sendTransaction"]>[1];
const borrowTx = {} as Parameters<ExternalProvider["sendBorrowTransaction"]>[0];
const borrowMeta = {} as Parameters<
  ExternalProvider["sendBorrowTransaction"]
>[1];

describe("hostWalletGuard", () => {
  it.effect("follows a bare-string transaction hash and reports it", () =>
    Effect.gen(function* () {
      const { adapter, issues } = adapterOver(
        new HostWallet(hash, { type: "cancelled" })
      );

      assert.strictEqual<unknown>(
        yield* adapter.sendTransaction(tx, meta),
        hash
      );
      assert.deepStrictEqual(issues, [
        {
          path: "externalProviders.provider.sendTransaction",
          message:
            'resolved to a bare string; resolve to { type: "success", txHash } instead',
        },
      ]);
    })
  );

  it.effect("follows a bare-string Borrow hash and reports it", () =>
    Effect.gen(function* () {
      const decline = async () => ({ type: "cancelled" });
      const { adapter, issues } = adapterOver(
        {
          sendBorrowTransaction: async () => hash,
          sendTransaction: decline,
          signMessage: decline,
          signTypedData: decline,
          switchChain: async () => undefined,
        },
        { borrowEnabled: true, layout: "dashboard" }
      );

      assert.strictEqual<unknown>(
        yield* adapter.sendBorrowTransaction(borrowTx, borrowMeta),
        hash
      );
      assert.deepStrictEqual(
        issues.map(({ path }) => path),
        ["externalProviders.provider.sendBorrowTransaction"]
      );
    })
  );

  it.effect("can't say what a transaction with an empty hash came to", () =>
    Effect.gen(function* () {
      const { adapter, issues } = adapterOver(
        new HostWallet("", { type: "cancelled" })
      );

      const error = yield* Effect.flip(adapter.sendTransaction(tx, meta));

      assert.strictEqual(error._tag, "WalletOutcomeUnknownError");
      assert.deepStrictEqual(
        issues.map(({ path }) => path),
        ["externalProviders.provider.sendTransaction"]
      );
    })
  );

  it.effect("rejects a bare-string signature and reports it", () =>
    Effect.gen(function* () {
      const { adapter, issues } = adapterOver(
        new HostWallet({ type: "cancelled" }, "0xsigned")
      );

      const error = yield* Effect.flip(adapter.signMessage("0xmessage"));

      assert.instanceOf(error, ExternalProviderError);
      assert.match(error.message, /signMessage resolved to a bare string/);
      assert.deepStrictEqual(
        issues.map(({ path }) => path),
        ["externalProviders.provider.signMessage"]
      );
    })
  );

  it.effect("passes tagged results and other calls through to the host", () =>
    Effect.gen(function* () {
      const wallet = new HostWallet(
        { type: "success", txHash: hash },
        { type: "success", signature: "0xsigned" }
      );
      const { adapter, issues } = adapterOver(wallet);

      assert.strictEqual<unknown>(
        yield* adapter.sendTransaction(tx, meta),
        hash
      );
      assert.strictEqual(yield* adapter.signMessage("0xmessage"), "0xsigned");
      yield* adapter.switchChain({ chainId: 10 });

      assert.deepStrictEqual(wallet.switched, [10]);
      assert.deepStrictEqual(issues, []);
    })
  );

  it.effect("calls a frozen host wallet", () =>
    Effect.gen(function* () {
      const switched: Array<number> = [];
      const { adapter, externalProviders } = adapterOver(
        Object.freeze({
          getTransactionStatus: async () => ({ status: "pending" }),
          sendTransaction: async () => ({ type: "success", txHash: hash }),
          signMessage: async () => ({ type: "success", signature: "0xsigned" }),
          switchChain: async (chainId: number) => {
            switched.push(chainId);
          },
        })
      );

      assert.strictEqual<unknown>(
        yield* adapter.sendTransaction(tx, meta),
        hash
      );
      assert.strictEqual(yield* adapter.signMessage("0xmessage"), "0xsigned");
      yield* adapter.switchChain({ chainId: 10 });
      assert.deepStrictEqual(switched, [10]);
      assert.isTrue(canTrackExternalRequests(externalProviders));
    })
  );

  it.each([
    [
      "frozen wallets",
      () => {
        const decline = async () => ({ type: "cancelled" });
        return Object.freeze({
          sendTransaction: decline,
          signMessage: decline,
          switchChain: async () => undefined,
        });
      },
    ],
    [
      "class instances that differ only inside",
      () => new HostWallet({ type: "cancelled" }, { type: "cancelled" }),
    ],
  ])("tells configurations with two %s apart", (_, makeWallet) => {
    const { guard, configuration } = adapterOver(makeWallet());

    assert.isTrue(Equal.equals(guard(configuration), guard(configuration)));
    assert.isFalse(
      Equal.equals(
        guard(configuration),
        guard(adapterOver(makeWallet()).configuration)
      )
    );
  });

  it("keeps one guarded wallet per host wallet across updates", () => {
    const { guard, configuration } = adapterOver(
      new HostWallet({ type: "cancelled" }, { type: "cancelled" })
    );

    assert.strictEqual(
      guard(configuration).externalProviders?.provider,
      guard({ ...configuration }).externalProviders?.provider
    );
  });
});
