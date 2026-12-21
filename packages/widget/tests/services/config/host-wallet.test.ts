import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import type { ConfigurationIssue } from "../../../src/domain/host-events/contract.ts";
import { checkHostConfiguration } from "../../../src/services/config/host-configuration.ts";
import { hostWalletGuard } from "../../../src/services/config/host-wallet.ts";
import {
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
const adapterOver = (wallet: HostWallet) => {
  const issues: Array<ConfigurationIssue> = [];
  const check = checkHostConfiguration(
    {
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
    adapter: new ExternalProvider({ current: externalProviders }),
  };
};

const tx = {} as Parameters<ExternalProvider["sendTransaction"]>[0];
const meta = {} as Parameters<ExternalProvider["sendTransaction"]>[1];

describe("hostWalletGuard", () => {
  it.effect("rejects a bare-string transaction hash and reports it", () =>
    Effect.gen(function* () {
      const { adapter, issues } = adapterOver(
        new HostWallet(hash, { type: "cancelled" })
      );

      const error = yield* Effect.flip(adapter.sendTransaction(tx, meta));

      assert.instanceOf(error, ExternalProviderError);
      assert.match(error.message, /sendTransaction resolved to a bare string/);
      assert.deepStrictEqual(issues, [
        {
          path: "externalProviders.provider.sendTransaction",
          message:
            'resolved to a bare string; resolve to { type: "success", txHash } instead',
        },
      ]);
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
