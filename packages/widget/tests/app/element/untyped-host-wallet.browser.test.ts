import { HttpResponse, http } from "msw";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { yieldApiRoute } from "../../mocks/api-routes.ts";
import { network } from "../../mocks/network.ts";
import { InstanceWallet } from "../../support/host-wallet.ts";
import {
  mountYieldWidget,
  type RecordedEvent,
} from "../../support/mount-yield-widget.ts";

// Script hosts set `externalProviders` without the public types, so the
// element alone stands between a malformed wallet and the widget calling it.

beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

beforeEach(() => {
  network.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json([{ id: "ethereum" }, { id: "optimism" }])
    )
  );
});

afterEach(() => {
  network.resetHandlers();
  document.body.replaceChildren();
});

/** An external provider as a script host writes it, typed or not. */
const untypedHost = (provider: unknown) => ({
  apiKey: "key",
  externalProviders: {
    type: "generic",
    currentAddress: "0x0000000000000000000000000000000000000001",
    currentChain: 1,
    supportedChainIds: [1, 10],
    provider,
  },
});

const configErrors = (events: ReadonlyArray<RecordedEvent>) =>
  events.flatMap((event) =>
    event.type === "yield-config-error" ? [event.detail] : []
  );

describe("an untyped host's external provider", () => {
  it("names each wallet function the host left out or mistyped", async () => {
    const widget = await mountYieldWidget(
      untypedHost({
        sendTransaction: async () => ({ type: "cancelled" }),
        signMessage: "sign",
        signZamaPermit: 1,
      })
    );

    expect(configErrors(widget.events)).toEqual([
      {
        issues: [
          {
            path: "externalProviders.provider.signMessage",
            message: "invalid value",
          },
          {
            path: "externalProviders.provider.signZamaPermit",
            message: "invalid value",
          },
          {
            path: "externalProviders.provider.switchChain",
            message: "invalid value",
          },
        ],
      },
    ]);
  });

  it.each([null, "wallet"])(
    "reports a provider that is not an object (%o)",
    async (provider) => {
      const widget = await mountYieldWidget(untypedHost(provider));

      expect(configErrors(widget.events)).toEqual([
        {
          issues: [
            { path: "externalProviders.provider", message: "invalid value" },
          ],
        },
      ]);
    }
  );

  it("reports missing staking and Borrow methods together", async () => {
    const widget = await mountYieldWidget({
      ...untypedHost({}),
      layout: "dashboard",
      borrowEnabled: true,
    });
    expect(
      configErrors(widget.events)[0]
        ?.issues.map(({ path }) => path)
        .sort()
    ).toEqual([
      "externalProviders.provider.sendBorrowTransaction",
      "externalProviders.provider.sendTransaction",
      "externalProviders.provider.signMessage",
      "externalProviders.provider.signTypedData",
      "externalProviders.provider.switchChain",
    ]);
  });

  it("calls a class instance wallet on the instance", async () => {
    const wallet = new InstanceWallet();
    const widget = await mountYieldWidget(untypedHost(wallet));

    await widget.switchChain(10);

    await expect.poll(() => wallet.chains).toEqual([10]);
    expect(configErrors(widget.events)).toEqual([]);
  });
});
