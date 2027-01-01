import { createConfig, createConnector, http as wagmiHttp } from "@wagmi/core";
import { connect, reconnect } from "@wagmi/core/actions";
import { HttpResponse, http } from "msw";
import { mainnet } from "viem/chains";
import { onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";

import { formatAddress } from "../../src/shared/lib/general.ts";
import { yieldApiYieldDtoFixture } from "../fixtures/index.ts";
import { legacyApiRoute, yieldApiRoute } from "../mocks/api-routes.ts";
import { mockDelay } from "../mocks/delay.ts";
import { setup as setupStakingFlow } from "./staking-flow/setup.ts";
import type { WidgetConfig } from "./support/contract.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { returnToPage } from "./support/page-visibility.ts";
import { describe, expect, it, vi } from "./support/test-extend.ts";
import { setup as setupTrustPosition } from "./trust-incentive-apy/setup.ts";

const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";

const makeTestConnector = ({
  id,
  onConnect = async () => {},
}: {
  readonly id: string;
  readonly onConnect?: () => Promise<void>;
}) =>
  createConnector((config) => ({
    id,
    name: id,
    type: id,
    connect: async (parameters) => {
      await onConnect();

      return {
        accounts: parameters?.withCapabilities
          ? [{ address: account, capabilities: {} }]
          : [account],
        chainId: mainnet.id,
      } as never;
    },
    disconnect: async () => {},
    getAccounts: async () => [account],
    getChainId: async () => mainnet.id,
    getProvider: async () => ({}),
    isAuthorized: async () => true,
    onAccountsChanged: () => {},
    onChainChanged: () => {},
    onDisconnect: () => config.emitter.emit("disconnect"),
  }));

const makeBlockingReconnect = () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const connector = makeTestConnector({
    id: "blocking-connector",
    onConnect: async () => {
      started.resolve();
      await release.promise;
    },
  });
  const wagmiConfig = createConfig({
    chains: [mainnet],
    connectors: [connector],
    storage: null,
    transports: { [mainnet.id]: wagmiHttp() },
  });

  return {
    release: release.resolve,
    run: () => reconnect(wagmiConfig),
    started: started.promise,
  };
};

const persistStaleWagmiConnection = async () => {
  const wagmiConfig = createConfig({
    chains: [mainnet],
    connectors: [makeTestConnector({ id: "persisted-non-external-connector" })],
    transports: { [mainnet.id]: wagmiHttp() },
  });
  const connector = wagmiConfig.connectors[0];

  if (!connector) throw new Error("Expected the test connector");

  await connect(wagmiConfig, { connector });
  await vi.waitFor(() => {
    expect(window.localStorage.getItem("wagmi.store")).not.toBeNull();
  });
};

const config = {
  apiKey: import.meta.env.VITE_API_KEY,
  externalProviders: {
    type: "generic",
    provider: {
      signMessage: async () =>
        ({ type: "success", signature: "signature" }) as const,
      switchChain: async () => {},
      sendTransaction: async () =>
        ({ type: "success", txHash: "hash" }) as const,
    },
    currentAddress: account,
    currentChain: mainnet.id,
    supportedChainIds: [mainnet.id],
  },
} satisfies WidgetConfig;

const mockKycStatus = ({ status }: { status: string | null }) => {
  let calls = 0;
  let currentStatus = status;
  let requestedAddress: string | null = null;

  const handler = http.get(
    yieldApiRoute("/v1/yields/:yieldId/kyc/status"),
    async ({ request }) => {
      await mockDelay();
      calls += 1;
      requestedAddress = new URL(request.url).searchParams.get("address");
      if (currentStatus === null)
        return new HttpResponse(null, { status: 400 });

      return HttpResponse.json({
        kycStatus: currentStatus,
        authorizeUrl: "https://issuer.example/verify",
      });
    }
  );

  return {
    handler,
    getCalls: () => calls,
    getRequestedAddress: () => requestedAddress,
    setStatus: (newStatus: string) => {
      currentStatus = newStatus;
    },
  };
};

const mockKycRequiredDefaultYield = ({ iframeAllowed = false } = {}) => {
  const baseYield = yieldApiYieldDtoFixture();
  const kycRequiredYield = yieldApiYieldDtoFixture({
    ...baseYield,
    mechanics: {
      ...baseYield.mechanics,
      requirements: {
        kycRequired: true,
        kyc: {
          kycMode: "oauth_redirect",
          iframeAllowed,
          authorizeUrl: "https://issuer.example/verify",
          eligibility: {
            defaultPolicy: "allow",
            countries: [],
            blockedCountries: [],
            blockedSubdivisions: [],
            usPersonAllowed: true,
            investorEligibility: [],
            subjectTypes: ["KYC"],
          },
        },
      },
    },
  });

  return [
    http.get(
      legacyApiRoute("/v2/networks/:network/addresses/:address/tokens"),
      async () => {
        await mockDelay();

        return HttpResponse.json([
          {
            token: baseYield.token,
            amount: "1",
            availableYields: [baseYield.id],
          },
        ]);
      }
    ),
    http.post(legacyApiRoute("/v1/tokens/balances"), async () => {
      await mockDelay();

      return HttpResponse.json([
        {
          token: baseYield.token,
          amount: "1",
          availableYields: [baseYield.id],
        },
      ]);
    }),
    http.get(yieldApiRoute("/v1/yields"), async () => {
      await mockDelay();

      return HttpResponse.json({
        items: [kycRequiredYield],
        total: 1,
        offset: 0,
        limit: 1,
      });
    }),
    http.get(yieldApiRoute(`/v1/yields/${baseYield.id}`), async () => {
      await mockDelay();

      return HttpResponse.json(kycRequiredYield);
    }),
  ];
};

describe("RWA KYC flow", () => {
  it("ignores a persisted non-external connection while another reconnect is running", async ({
    worker,
  }) => {
    const reconnectBlocker = makeBlockingReconnect();
    window.localStorage.removeItem("wagmi.store");
    await persistStaleWagmiConnection();
    const blockingReconnect = reconnectBlocker.run();
    await reconnectBlocker.started;

    try {
      const kycStatus = mockKycStatus({ status: "not_started" });

      worker.use(...mockKycRequiredDefaultYield(), kycStatus.handler);

      const app = await mountWidget(config);

      try {
        await expect
          .element(app.getByTestId("kyc-gate-card-start_kyc"), {
            timeout: 5_000,
          })
          .toBeInTheDocument();
        await expect
          .poll(kycStatus.getRequestedAddress)
          .toBe(account.toLowerCase());
      } finally {
        await app.unmount();
      }
    } finally {
      reconnectBlocker.release();
      await blockingReconnect;
      window.localStorage.removeItem("wagmi.store");
    }
  });

  it("shows not started verification card and fetches wallet status", async ({
    worker,
  }) => {
    const kycStatus = mockKycStatus({ status: "not_started" });

    worker.use(...mockKycRequiredDefaultYield(), kycStatus.handler);

    const app = await mountWidget(config);

    await expect
      .element(app.getByTestId("kyc-gate-card-start_kyc"))
      .toBeInTheDocument();
    await expect
      .element(app.getByText("Identity verification required"))
      .toBeInTheDocument();
    await expect
      .poll(kycStatus.getRequestedAddress)
      .toBe(account.toLowerCase());

    await app.unmount();
  });

  it("lets the wallet check an unavailable status and retry a rejected verification", async ({
    worker,
  }) => {
    const kycStatus = mockKycStatus({ status: null });
    worker.use(
      ...mockKycRequiredDefaultYield({ iframeAllowed: true }),
      kycStatus.handler
    );
    const app = await mountWidget(config);

    await expect
      .element(app.getByText("Verification status unavailable"))
      .toBeInTheDocument();
    kycStatus.setStatus("rejected");
    await userEvent.click(app.getByTestId("kyc-gate-check-status"));

    await expect
      .element(app.getByText("Verification not approved"))
      .toBeInTheDocument();
    await userEvent.click(app.getByTestId("kyc-gate-verify"));
    await expect
      .element(app.getByTestId("kyc-verification-modal"))
      .toBeVisible();

    await app.unmount();
  });

  it("opens verification externally when iframe is not allowed, and reads the status again on return", async ({
    worker,
  }) => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const kycStatus = mockKycStatus({ status: "not_started" });

    worker.use(...mockKycRequiredDefaultYield(), kycStatus.handler);

    const app = await mountWidget(config);

    await expect
      .element(app.getByTestId("kyc-gate-card-start_kyc"))
      .toBeInTheDocument();

    await userEvent.click(app.getByTestId("kyc-gate-verify"));

    expect(openSpy).toHaveBeenCalledWith(
      "https://issuer.example/verify",
      "_blank",
      "noopener,noreferrer"
    );
    await expect
      .poll(() => app.getByTestId("kyc-verification-modal").elements().length)
      .toBe(0);

    // Verified, but not yet known here: the wallet can ask right away.
    const checkStatus = app.getByTestId("kyc-gate-check-status");
    await expect.element(checkStatus).toBeVisible();
    kycStatus.setStatus("rejected");
    await userEvent.click(checkStatus);
    await expect
      .element(app.getByTestId("kyc-gate-card-rejected"))
      .toHaveAttribute("role", "status");
    await expect.element(checkStatus).toBeVisible();

    // Back from the provider's tab, moments after the last read.
    kycStatus.setStatus("approved");
    returnToPage();
    await expect
      .poll(() => app.getByTestId(/^kyc-gate-card/).elements().length)
      .toBe(0);

    openSpy.mockRestore();
    await app.unmount();
  });

  it("opens verification in a dialog when the provider allows it, and checks the status as it closes", async ({
    worker,
  }) => {
    const kycStatus = mockKycStatus({ status: "not_started" });

    worker.use(
      ...mockKycRequiredDefaultYield({ iframeAllowed: true }),
      kycStatus.handler
    );

    const app = await mountWidget(config);

    await expect
      .element(app.getByTestId("kyc-gate-card-start_kyc"))
      .toBeInTheDocument();
    const statusReads = kycStatus.getCalls();

    await userEvent.click(app.getByTestId("kyc-gate-verify"));

    await expect
      .element(app.getByTestId("kyc-verification-modal"))
      .toBeVisible();
    await expect
      .element(app.getByTestId("kyc-verification-iframe"))
      .toHaveAttribute("src", "https://issuer.example/verify");

    kycStatus.setStatus("approved");
    await userEvent.click(app.getByTestId("kyc-verification-close"));

    await expect
      .poll(() => app.getByTestId("kyc-verification-modal").elements().length)
      .toBe(0);
    await expect.poll(kycStatus.getCalls).toBeGreaterThan(statusReads);
    await expect
      .poll(() => app.getByTestId(/^kyc-gate-card/).elements().length)
      .toBe(0);

    await app.unmount();
  });

  it("reads the status again on return once the verification dialog was closed while pending", async ({
    worker,
  }) => {
    const kycStatus = mockKycStatus({ status: "not_started" });
    worker.use(
      ...mockKycRequiredDefaultYield({ iframeAllowed: true }),
      kycStatus.handler
    );
    const app = await mountWidget(config);
    await userEvent.click(app.getByTestId("kyc-gate-verify"));
    await expect
      .element(app.getByTestId("kyc-verification-modal"))
      .toBeVisible();

    // The provider still shows its page: nothing is read under it.
    const readsBefore = kycStatus.getCalls();
    returnToPage();
    kycStatus.setStatus("pending");
    await userEvent.click(app.getByTestId("kyc-verification-close"));
    await expect
      .element(app.getByTestId("kyc-gate-card-pending"))
      .toBeInTheDocument();
    expect(kycStatus.getCalls()).toBe(readsBefore + 1);

    // The user finishes elsewhere, such as from a link in an email.
    kycStatus.setStatus("approved");
    returnToPage();
    await expect
      .poll(() => app.getByTestId(/^kyc-gate-card/).elements().length)
      .toBe(0);
    await app.unmount();
  });

  it("remembers an opened verification while the user is on another page of the Widget", async ({
    worker,
  }) => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    onTestFinished(() => openSpy.mockRestore());
    const kycStatus = mockKycStatus({ status: "not_started" });
    worker.use(...mockKycRequiredDefaultYield(), kycStatus.handler);
    const app = await mountWidget(config);
    await userEvent.click(app.getByTestId("kyc-gate-verify"));

    const card = app.getByTestId(/^kyc-gate-card/);
    const manage = app.getByRole("tab", { name: "Manage", exact: true });
    const earn = app.getByRole("tab", { name: "Earn", exact: true });
    await manage.click();
    await expect.element(card).not.toBeInTheDocument();
    await earn.click();
    await expect
      .element(app.getByTestId("kyc-gate-check-status"))
      .toBeVisible();

    // Verified, and back in the tab while the Widget shows another page.
    await manage.click();
    await expect.element(card).not.toBeInTheDocument();
    kycStatus.setStatus("approved");
    const readsBefore = kycStatus.getCalls();
    returnToPage();
    await expect.poll(kycStatus.getCalls).toBe(readsBefore + 1);
    await earn.click();
    await expect.element(app.getByTestId("select-opportunity")).toBeVisible();
    await expect.element(card).not.toBeInTheDocument();
    await app.unmount();
  });

  it("keeps an opened verification when the host reports the same address in lowercase", async ({
    worker,
  }) => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    onTestFinished(() => openSpy.mockRestore());
    const kycStatus = mockKycStatus({ status: "not_started" });
    worker.use(...mockKycRequiredDefaultYield(), kycStatus.handler);
    const app = await mountWidget(config);
    await userEvent.click(app.getByTestId("kyc-gate-verify"));
    const checkStatus = app.getByTestId("kyc-gate-check-status");
    await expect.element(checkStatus).toBeVisible();

    await app.update({
      externalProviders: {
        ...config.externalProviders,
        currentAddress: account.toLowerCase(),
      },
    });
    await expect
      .element(app.getByText(formatAddress(account.toLowerCase())))
      .toBeInTheDocument();
    await expect.element(checkStatus).toBeVisible();

    kycStatus.setStatus("approved");
    returnToPage();
    await expect
      .poll(() => app.getByTestId(/^kyc-gate-card/).elements().length)
      .toBe(0);
    await app.unmount();
  });

  it("refreshes pending status with Check status", async ({ worker }) => {
    const kycStatus = mockKycStatus({ status: "pending" });

    worker.use(...mockKycRequiredDefaultYield(), kycStatus.handler);

    const app = await mountWidget(config);

    await expect
      .element(app.getByTestId("kyc-gate-card-pending"))
      .toBeInTheDocument();

    kycStatus.setStatus("approved");
    await userEvent.click(app.getByTestId("kyc-gate-check-status"));

    await expect
      .poll(() => app.getByTestId(/^kyc-gate-card/).elements().length)
      .toBe(0);

    await app.unmount();
  });

  it("keeps enter action 412 KYC failures on the global error path", async ({
    worker,
  }) => {
    const { customConnectors } = await setupStakingFlow(worker);

    const kycStatus = mockKycStatus({ status: "approved" });

    worker.use(
      kycStatus.handler,
      http.post(yieldApiRoute("/v1/actions/enter"), async () => {
        await mockDelay();

        return HttpResponse.json(
          {
            message: "KYC required",
            details: {
              protocol: "Superstate",
              authorizeUrl: "https://issuer.example/verify",
            },
          },
          { status: 412 }
        );
      })
    );

    const app = await mountWidget({}, { wallets: customConnectors });

    await expect
      .element(app.getByText(formatAddress(account)))
      .toBeInTheDocument();

    await app.getByTestId("select-opportunity").click();

    await app
      .getByTestId("select-modal__container")
      .getByTestId(/^select-opportunity__item_avalanche-avax-liquid-staking/)
      .click();

    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    await userEvent.click(app.getByText("Stake").last());

    await expect
      .element(app.getByText("Something went wrong"))
      .toBeInTheDocument();
    await expect
      .poll(() => app.getByTestId("kyc-gate-card-start_kyc").elements().length)
      .toBe(0);

    await app.unmount();
  });

  it("keeps exit action 412 KYC failures on the global error path", async ({
    worker,
  }) => {
    const { account, customConnectors, yieldId, setUrl } =
      await setupTrustPosition(worker);

    setUrl({
      accountId: account,
      balanceId: "default",
      yieldId,
    });

    const kycStatus = mockKycStatus({ status: "approved" });

    worker.use(
      kycStatus.handler,
      http.post(yieldApiRoute("/v1/actions/exit"), async () => {
        await mockDelay();

        return HttpResponse.json(
          {
            message: "KYC required",
            details: {
              protocol: "Superstate",
              authorizeUrl: "https://issuer.example/verify",
            },
          },
          { status: 412 }
        );
      })
    );

    const app = await mountWidget({}, { wallets: customConnectors });

    await expect.element(app.getByText("Trust USDA Earn")).toBeInTheDocument();

    const withdrawButton = app
      .getByRole("button", { exact: true, name: "Withdraw" })
      .last();

    await expect.element(withdrawButton).toBeEnabled();
    await userEvent.click(withdrawButton);

    await expect
      .element(app.getByText("Something went wrong"))
      .toBeInTheDocument();
    await expect
      .poll(() => app.getByTestId("kyc-gate-card-start_kyc").elements().length)
      .toBe(0);

    await app.unmount();
  });
});
