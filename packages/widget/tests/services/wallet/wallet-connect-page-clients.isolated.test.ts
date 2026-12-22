/** What the page's AppKit is created with, over a stand-in for its SDKs. */
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { walletConnectPageClients } from "../../../src/services/wallet/internal/platform/wallet-connect-page-clients.ts";

const appKit = vi.hoisted(() => ({
  networks: [] as ReadonlyArray<{ readonly chainNamespace?: string }>,
}));

vi.mock("@reown/appkit/core", () => ({
  createAppKit: (options: typeof appKit) => {
    appKit.networks = options.networks;
    return {};
  },
}));
vi.mock("@walletconnect/universal-provider", () => ({
  UniversalProvider: { init: async () => ({}) },
}));

beforeAll(() => {
  vi.stubGlobal("window", { location: { origin: "https://host.test" } });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

it("lists Polkadot wallets by the relay chain, where the explorer has them", async () => {
  await walletConnectPageClients.appKit();

  expect(
    appKit.networks.find(({ chainNamespace }) => chainNamespace === "polkadot")
  ).toMatchObject({
    caipNetworkId: "polkadot:91b171bb158e2d3848fa23a9f1c25182",
  });
});
