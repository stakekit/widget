import { Result } from "effect";
import { describe, expect, it } from "vitest";

import {
  ProviderId,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  EvmChainIds,
  MiscChainIds,
  SubstrateChainIds,
} from "../../../src/domain/wallet/chain-ids.ts";
import type { SKBorrowWallet } from "../../../src/public-api/types.ts";
import {
  decodeHostConfiguration,
  InvalidHostConfiguration,
} from "../../../src/services/config/host-decode.ts";
import {
  decliningHostWallet,
  InstanceWallet,
} from "../../support/host-wallet.ts";

const withProvider = (provider: unknown, borrowEnabled = false) =>
  decodeHostConfiguration({
    apiKey: "api-key",
    borrowEnabled,
    layout: "dashboard",
    externalProviders: {
      currentAddress: "0xWallet",
      provider,
      type: "generic",
    },
    variant: "default",
  });

describe("decodeHostConfiguration", () => {
  it("rejects an empty API key", () => {
    const result = decodeHostConfiguration({
      apiKey: "",
      variant: "default",
    });

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.issues).toEqual([
        "host-configuration-decode-failed",
      ]);
      expect(result.failure.issuePaths).toEqual(["apiKey"]);
    }
  });

  it("collects independent semantic issues and their paths", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      borrowEnabled: true,
      layout: "compact",
      variant: "default",
      yieldGrouping: "flat",
    });

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.issues).toEqual([
        "borrow-requires-dashboard",
        "borrow-requires-category-grouping",
      ]);
      expect(result.failure.issuePaths).toEqual(["layout", "yieldGrouping"]);
    }
  });

  it.each([
    {
      missing: "sendBorrowTransaction",
      provider: { ...decliningHostWallet, signTypedData: async () => {} },
    },
    {
      missing: "signTypedData",
      provider: {
        ...decliningHostWallet,
        sendBorrowTransaction: async () => {},
        signTypedData: "not a function",
      },
    },
  ])(
    "rejects Borrow when the external provider has no $missing",
    ({ missing, provider }) => {
      const result = withProvider(provider, true);

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure.issues).toEqual([
          "borrow-provider-capability-missing",
        ]);
        expect(result.failure.issuePaths).toEqual([
          `externalProviders.provider.${missing}`,
        ]);
      }
    }
  );

  it.each([
    { borrowEnabled: false, provider: "invalid" },
    { borrowEnabled: true, provider: null },
    { borrowEnabled: false, provider: 42 },
    { borrowEnabled: true, provider: async () => {} },
  ])(
    "rejects a provider that is not a wallet object ($provider)",
    ({ borrowEnabled, provider }) => {
      const result = withProvider(provider, borrowEnabled);

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure).toBeInstanceOf(InvalidHostConfiguration);
        expect(result.failure.issues).toEqual([
          "host-configuration-decode-failed",
        ]);
        expect(result.failure.issuePaths).toEqual([
          "externalProviders.provider",
        ]);
      }
    }
  );

  it("names every wallet function an untyped host left out or mistyped", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      externalProviders: {
        currentAddress: "0xWallet",
        provider: {
          sendTransaction: async () => ({ type: "cancelled" }),
          signMessage: "sign",
          signZamaPermit: { sign: async () => ({ type: "cancelled" }) },
          getTransactionStatus: "https://host.example/status",
        },
        type: "generic",
      },
      language: "de",
      variant: "default",
    });

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.issues).toEqual([
        "host-configuration-decode-failed",
      ]);
      expect([...result.failure.issuePaths].sort()).toEqual([
        "externalProviders.provider.getTransactionStatus",
        "externalProviders.provider.signMessage",
        "externalProviders.provider.signZamaPermit",
        "externalProviders.provider.switchChain",
        "language",
      ]);
    }
  });

  it("keeps a class instance wallet whose methods read its private state", async () => {
    const wallet = new InstanceWallet();

    const result = withProvider(wallet, true);

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      const decoded = result.success.configuration.externalProviders;
      expect(decoded?.borrow).toBe(true);
      expect(decoded?.provider).toBe(wallet);
      if (decoded?.borrow) await decoded.provider.switchChain(10);
      expect(wallet.chains).toEqual([10]);
    }
  });

  it("accepts a wallet without its optional callbacks or with them unset", () => {
    for (const provider of [
      decliningHostWallet,
      {
        ...decliningHostWallet,
        getTransactionStatus: undefined,
        signZamaPermit: undefined,
      },
    ]) {
      const result = withProvider(provider);

      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success.configuration.externalProviders?.provider).toBe(
          provider
        );
      }
    }
  });

  it("captures Borrow capability from borrowEnabled, not provider flags", () => {
    const provider: SKBorrowWallet = {
      sendBorrowTransaction: async () => ({ type: "success", txHash: "hash" }),
      sendTransaction: async () => ({ type: "success", txHash: "hash" }),
      signMessage: async () => ({ type: "success", signature: "signature" }),
      signTypedData: async () => ({
        type: "success",
        signature: "typed-signature",
      }),
      switchChain: async () => {},
    };
    const decode = (borrowEnabled: boolean) =>
      decodeHostConfiguration({
        apiKey: "api-key",
        borrowEnabled,
        layout: "dashboard",
        externalProviders: {
          currentAddress: "0xWallet",
          provider,
          type: "generic",
        },
        variant: "default",
      });

    const enabled = decode(true);
    const disabled = decode(false);

    expect(Result.isSuccess(enabled) && Result.isSuccess(disabled)).toBe(true);
    if (Result.isSuccess(enabled) && Result.isSuccess(disabled)) {
      expect(enabled.success.configuration.externalProviders).toMatchObject({
        borrow: true,
        provider,
      });
      expect(disabled.success.configuration.externalProviders).toMatchObject({
        borrow: false,
        provider,
      });
    }
  });

  it("rejects an external provider without its opaque provider capability", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      externalProviders: {
        currentAddress: "0xWallet",
        type: "generic",
      },
      variant: "default",
    });

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.issues).toEqual([
        "host-configuration-decode-failed",
      ]);
      expect(result.failure.issuePaths).toEqual(["externalProviders.provider"]);
    }
  });

  it.each([
    { institutionalWallets: true, variant: "default" },
    { variant: "finery" },
  ] as const)(
    "rejects an external provider with institutional wallets (%o)",
    (settings) => {
      const result = decodeHostConfiguration({
        apiKey: "api-key",
        externalProviders: {
          currentAddress: "0xWallet",
          provider: decliningHostWallet,
          type: "generic",
        },
        ...settings,
      });

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure.issues).toEqual([
          "institutional-wallets-with-external-provider",
        ]);
        expect(result.failure.issuePaths).toEqual(["externalProviders"]);
      }
    }
  );

  it("drops a validatorsConfig entry under an unknown network and keeps the rest", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      validatorsConfig: {
        "*": { preferredOnly: true },
        ethereum: { allowed: ["0xvalidator"] },
        "not-a-network": { blocked: ["0xother"] },
      },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.success.configuration.validatorsConfig).toEqual({
        "*": { preferredOnly: true },
        ethereum: { allowed: ["0xvalidator"] },
      });
      expect(result.success.warnings).toEqual([
        {
          _tag: "UnknownNetworkKey",
          field: "validatorsConfig",
          key: "not-a-network",
        },
      ]);
    }
  });

  it("drops an unknown preferred order and keeps the rest of the validator policy", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      validatorsConfig: {
        ethereum: { preferred: ["0xvalidator"], preferredOrder: "listed" },
        solana: {
          allowed: ["validator"],
          preferred: ["validator"],
          preferredOrder: "apr",
        },
      },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      // Dropping the whole policy would lift its allowlist.
      expect(result.success.configuration.validatorsConfig).toEqual({
        ethereum: { preferred: ["0xvalidator"], preferredOrder: "listed" },
        solana: { allowed: ["validator"], preferred: ["validator"] },
      });
      expect(result.success.warnings).toEqual([
        {
          _tag: "InvalidEntry",
          field: "validatorsConfig",
          path: "solana.preferredOrder",
        },
      ]);
    }
  });

  it("keeps a policy's allowlist however the host defines it when its preferred order is unknown", () => {
    const solana = { preferredOrder: "apr" };
    Object.defineProperty(solana, "allowed", { value: ["validator"] });
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      validatorsConfig: { solana },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.success.configuration.validatorsConfig).toEqual({
        solana: { allowed: ["validator"] },
      });
    }
  });

  it("decodes preferred token yields as yield IDs or the default choice, dropping an invalid one", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      preferredTokenYieldsPerNetwork: {
        ethereum: {
          "ethereum-": "ethereum-eth-lido-staking",
          "ethereum-0xa": "*",
          "ethereum-0xb": "",
        },
      },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(
        result.success.configuration.preferredTokenYieldsPerNetwork
      ).toEqual({
        ethereum: {
          "ethereum-": YieldId.make("ethereum-eth-lido-staking"),
          "ethereum-0xa": "*",
        },
      });
      expect(result.success.warnings).toEqual([
        {
          _tag: "InvalidEntry",
          field: "preferredTokenYieldsPerNetwork",
          path: "ethereum.ethereum-0xb",
        },
      ]);
    }
  });

  it("drops a null preferred token yield under a known network and keeps the rest", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      hideGasFee: true,
      preferredTokenYieldsPerNetwork: {
        ethereum: { "ethereum-": null, "ethereum-0xa": "*" },
      },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.success.configuration.hideGasFee).toBe(true);
      expect(
        result.success.configuration.preferredTokenYieldsPerNetwork
      ).toEqual({ ethereum: { "ethereum-0xa": "*" } });
      expect(result.success.warnings).toEqual([
        {
          _tag: "InvalidEntry",
          field: "preferredTokenYieldsPerNetwork",
          path: "ethereum.ethereum-",
        },
      ]);
    }
  });

  it("drops a non-string chainIconMapping value under an unknown network and keeps the rest", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      chainIconMapping: {
        ethereum: "https://icons.example/ethereum.svg",
        "not-a-network": 42,
      },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.success.configuration.chainIconMapping).toEqual({
        ethereum: "https://icons.example/ethereum.svg",
      });
      expect(result.success.warnings).toEqual([
        {
          _tag: "UnknownNetworkKey",
          field: "chainIconMapping",
          key: "not-a-network",
        },
      ]);
    }
  });

  it("drops the supported chains a host wallet can be handed no transaction for", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      externalProviders: {
        type: "generic",
        currentAddress: "",
        provider: decliningHostWallet,
        supportedChainIds: [
          EvmChainIds.Ethereum,
          MiscChainIds.Cardano,
          MiscChainIds.Near,
          MiscChainIds.Tezos,
          MiscChainIds.Solana,
          MiscChainIds.Ton,
          MiscChainIds.Tron,
          SubstrateChainIds.Polkadot,
          SubstrateChainIds.Bittensor,
        ],
      },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(
        result.success.configuration.externalProviders?.supportedChainIds
      ).toEqual([
        EvmChainIds.Ethereum,
        MiscChainIds.Solana,
        MiscChainIds.Ton,
        MiscChainIds.Tron,
        SubstrateChainIds.Bittensor,
      ]);
      expect(result.success.warnings).toEqual(
        [
          MiscChainIds.Cardano,
          MiscChainIds.Near,
          MiscChainIds.Tezos,
          SubstrateChainIds.Polkadot,
        ].map((chainId) => ({ _tag: "UnsupportedChain", chainId }))
      );
    }
  });

  it("drops an invalid yieldProviderOrder provider ID and keeps the rest", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      yieldProviderOrder: { defi: ["morpho", "", "aave"], stake: ["lido"] },
      variant: "default",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.success.configuration.yieldProviderOrder).toEqual({
        defi: [ProviderId.make("morpho"), ProviderId.make("aave")],
        stake: [ProviderId.make("lido")],
      });
      expect(result.success.warnings).toEqual([
        { _tag: "InvalidEntry", field: "yieldProviderOrder", path: "defi.1" },
      ]);
    }
  });

  it("rejects malformed value-shaped input with sanitized paths", () => {
    const result = decodeHostConfiguration({
      apiKey: "api-key",
      layout: "yes",
      secretHostValue: "must-not-appear-in-diagnostics",
      variant: "default",
    });

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure).toBeInstanceOf(InvalidHostConfiguration);
      expect(result.failure.issues).toEqual([
        "host-configuration-decode-failed",
      ]);
      expect(result.failure.issuePaths).toEqual(["layout"]);
      expect(JSON.stringify(result.failure)).not.toContain(
        "must-not-appear-in-diagnostics"
      );
    }
  });
});
