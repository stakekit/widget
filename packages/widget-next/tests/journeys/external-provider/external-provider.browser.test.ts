import { avalanche, mainnet } from "viem/chains";
import { userEvent } from "vitest/browser";

import {
  solana,
  ton,
} from "../../../src/services/wallet/internal/adapters/configured-chains.ts";
import { formatAddress } from "../../../src/shared/lib/general.ts";
import type { WidgetConfigChanges } from "../support/contract.ts";
import { legacyKnownBug, mountWidget } from "../support/mount-widget.ts";
import { describe, expect, it, vi } from "../support/test-extend.ts";
import { setup } from "./setup.ts";

describe("External Provider", () => {
  // The old Widget keeps a network dialog open across a host's
  // `externalProviders` update; the old journey remounted it instead.
  legacyKnownBug(
    "network dialog open after the host updates externalProviders"
  )(
    "Handles changing address and supported chains correctly",
    async ({ worker }) => {
      setup(worker);

      const switchChainSpy = vi.fn<(chainId: number) => Promise<void>>(
        async () => {}
      );
      const sendTransactionSpy = vi.fn(async () => "hash");

      const config = {
        externalProviders: {
          type: "generic",
          provider: {
            signMessage: async () => "hash",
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
    }
  );

  it("shows a recoverable notice while the host's chain is not enabled", async ({
    worker,
  }) => {
    setup(worker);

    const plasmaChainId = 9745;
    const config = {
      externalProviders: {
        type: "generic",
        provider: {
          signMessage: async () => "hash",
          switchChain: async () => {},
          sendTransaction: async () => "hash",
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
