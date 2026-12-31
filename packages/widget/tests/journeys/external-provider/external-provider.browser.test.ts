import { HttpResponse, http } from "msw";
import { avalanche, mainnet } from "viem/chains";
import { userEvent } from "vitest/browser";

import {
  solana,
  ton,
} from "../../../src/services/wallet/internal/adapters/configured-chains.ts";
import { formatAddress } from "../../../src/shared/lib/general.ts";
import { legacyApiRoute, yieldApiRoute } from "../../mocks/api-routes.ts";
import type { WidgetConfigChanges } from "../support/contract.ts";
import { mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it, vi } from "../support/test-extend.ts";
import { setup } from "./setup.ts";

describe("External Provider", () => {
  it("loads the explicit Earn token's directory before supplemental offers and balance pricing, then reuses it after ranking", async ({
    worker,
  }) => {
    const ether = {
      token: {
        network: "ethereum",
        name: "Ethereum",
        symbol: "ETH",
        decimals: 18,
      },
      availableYields: ["ethereum-eth-native-staking"],
    };
    // The first and highest-value option is not the host's choice.
    const usdc = {
      token: {
        network: "ethereum",
        name: "USD Coin",
        symbol: "USDC",
        decimals: 6,
        address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      },
      availableYields: ["ethereum-usdc-lending"],
    };
    const release = Promise.withResolvers<void>();
    const offers = vi.fn();
    const scanning = vi.fn();
    const pricing = vi.fn();
    const directories: Array<string | null> = [];
    worker.use(
      http.get(legacyApiRoute("/v1/tokens"), async ({ request }) => {
        if (new URL(request.url).searchParams.get("enter") === "true") {
          return HttpResponse.json([usdc, ether]);
        }
        offers();
        await release.promise;
        return HttpResponse.json([
          {
            token: usdc.token,
            availableYields: ["ethereum-usdc-midas-mglobal-vault"],
          },
        ]);
      }),
      http.get(
        legacyApiRoute("/v2/networks/:network/addresses/:address/tokens"),
        async () => {
          scanning();
          await release.promise;
          return HttpResponse.json([
            { ...usdc, amount: "10000" },
            { ...ether, amount: "3" },
          ]);
        }
      ),
      http.post(legacyApiRoute("/v1/tokens/prices"), async () => {
        pricing();
        await release.promise;
        return HttpResponse.json({
          "ethereum-undefined": { price: 2000, price_24_h: 0 },
          [`ethereum-${usdc.token.address}`]: { price: 1, price_24_h: 0 },
        });
      }),
      http.get(yieldApiRoute("/v1/yields"), ({ request }) => {
        directories.push(new URL(request.url).searchParams.get("token"));
        // Let the standard ETH directory handler serve the response.
      })
    );

    const app = await mountWidget({
      externalProviders: {
        type: "generic",
        currentAddress: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
        currentChain: mainnet.id,
        supportedChainIds: [mainnet.id],
        initToken: "ethereum-",
        provider: {
          signMessage: async () =>
            ({ type: "success", signature: "hash" }) as const,
          switchChain: async () => {},
          sendTransaction: async () =>
            ({ type: "success", txHash: "hash" }) as const,
        },
      },
    });

    try {
      await expect.poll(() => scanning).toHaveBeenCalled();
      await expect.poll(() => offers).toHaveBeenCalled();
      await expect.poll(() => directories).toEqual(["ETH"]);
    } finally {
      release.resolve();
    }

    await expect.poll(() => pricing).toHaveBeenCalled();
    await expect
      .element(app.getByTestId("stake-token-section-max-button"))
      .toBeEnabled();
    await expect
      .element(
        app.getByTestId("select-token").getByText("ETH", { exact: true })
      )
      .toBeVisible();
    expect(directories).toEqual(["ETH"]);
    await app.unmount();
  });

  it("Handles changing address and supported chains correctly", async ({
    worker,
  }) => {
    setup(worker);

    const switchChainSpy = vi.fn<(chainId: number) => Promise<void>>(
      async () => {}
    );
    const sendTransactionSpy = vi.fn(
      async () => ({ type: "success", txHash: "hash" }) as const
    );

    const config = {
      externalProviders: {
        type: "generic",
        provider: {
          signMessage: async () =>
            ({ type: "success", signature: "hash" }) as const,
          switchChain: switchChainSpy,
          sendTransaction: sendTransactionSpy,
        },
        currentAddress: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
        supportedChainIds: [mainnet.id, avalanche.id, solana.id, ton.id],
      },
    } satisfies WidgetConfigChanges;

    const app = await mountWidget(config);

    await expect
      .element(
        app.getByText(formatAddress(config.externalProviders.currentAddress))
      )
      .toBeInTheDocument();

    const chainNames = {
      eth: "Ethereum",
      avalanche: "Avalanche",
      solana: "Solana",
      ton: "TON",
    } as const;

    const chainText = app.getByText(
      new RegExp(
        `${chainNames.eth}|${chainNames.avalanche}|${chainNames.solana}|${chainNames.ton}`
      )
    );

    await expect.element(chainText).toBeInTheDocument();

    await chainText.click();

    const getChainOptions = () =>
      app.getByTestId(/^wallet-chain-\d+$/).elements();

    await expect.poll(() => getChainOptions().length).toBe(4);

    const solanaOption = app
      .getByTestId(/^wallet-chain-\d+$/)
      .getByText(chainNames.solana);

    await solanaOption.click();

    await expect.poll(() => switchChainSpy).toHaveBeenCalledWith(501);

    await userEvent.keyboard("[Escape]");

    await app.update({
      externalProviders: {
        ...config.externalProviders,
        supportedChainIds: [avalanche.id, ton.id],
      },
    });

    await expect
      .poll(() =>
        app.getByText(new RegExp(`${chainNames.avalanche}|${chainNames.ton}`))
      )
      .toBeTruthy();

    const chainButton = app.getByText(
      new RegExp(`${chainNames.avalanche}|${chainNames.ton}`)
    );

    await chainButton.click();

    await expect.poll(() => getChainOptions().length).toBe(2);

    const tonOption = app
      .getByTestId(/^wallet-chain-\d+$/)
      .getByText(chainNames.ton);

    await tonOption.click();

    await expect.poll(() => switchChainSpy).toHaveBeenCalledWith(ton.id);

    await userEvent.keyboard("[Escape]");

    expect(sendTransactionSpy).not.toHaveBeenCalled();

    config.externalProviders.currentAddress =
      "0xB7c5273e79E2aDD234EBC07d87F3824e0f94B2f7";

    await app.update({
      externalProviders: {
        ...config.externalProviders,
        supportedChainIds: [avalanche.id, ton.id],
      },
    });

    await expect
      .element(
        app.getByText(formatAddress(config.externalProviders.currentAddress))
      )
      .toBeInTheDocument();

    const prevAddress = config.externalProviders.currentAddress;
    config.externalProviders.currentAddress = "";

    await app.update({
      externalProviders: {
        ...config.externalProviders,
        supportedChainIds: [avalanche.id, ton.id],
      },
    });

    await expect
      .poll(() => app.getByText(formatAddress(prevAddress)).length)
      .toBe(0);

    config.externalProviders.currentAddress =
      "0xB7c5273e79E2aDD234EBC07d87F3824e0f94B2f7";

    await app.update({
      externalProviders: {
        ...config.externalProviders,
        supportedChainIds: [avalanche.id, ton.id],
      },
    });

    await expect
      .element(
        app.getByText(formatAddress(config.externalProviders.currentAddress))
      )
      .toBeInTheDocument();
    await app.unmount();
  });

  it("shows a recoverable notice while the host's chain is not enabled", async ({
    worker,
  }) => {
    setup(worker);

    const plasmaChainId = 9745;
    const config = {
      externalProviders: {
        type: "generic",
        provider: {
          signMessage: async () =>
            ({ type: "success", signature: "hash" }) as const,
          switchChain: async () => {},
          sendTransaction: async () =>
            ({ type: "success", txHash: "hash" }) as const,
        },
        currentAddress: "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7",
        currentChain: plasmaChainId,
        supportedChainIds: [plasmaChainId],
      },
    } satisfies WidgetConfigChanges;

    const app = await mountWidget(config);

    await expect
      .element(
        app
          .getByTestId("network-not-supported")
          .getByText("Network not supported")
      )
      .toBeInTheDocument();
    expect(app.getByTestId("widget-unavailable").elements()).toHaveLength(0);

    await app.update({
      externalProviders: {
        ...config.externalProviders,
        currentChain: mainnet.id,
        supportedChainIds: [plasmaChainId, mainnet.id],
      },
    });

    await expect
      .element(
        app.getByText(formatAddress(config.externalProviders.currentAddress))
      )
      .toBeInTheDocument();
    expect(app.getByTestId("network-not-supported").elements()).toHaveLength(0);
    await app.unmount();
  });
});
