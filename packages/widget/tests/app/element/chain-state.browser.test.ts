import { HttpResponse, http } from "msw";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
} from "vitest";

import { skSelector } from "../../../src/ui/sk-attributes.ts";
import { mockWalletListFactory } from "../../journeys/support/mock-connector.ts";
import { yieldApiRoute } from "../../mocks/api-routes.ts";
import { network } from "../../mocks/network.ts";
import {
  mountYieldWidget,
  type RecordedEvent,
  settle,
} from "../../support/mount-yield-widget.ts";

// The wallet reports the chain state, so the API answers: the wallets start
// over the networks it enables.
beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

beforeEach(() => {
  network.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json([
        { id: "ethereum" },
        { id: "optimism" },
        { id: "arbitrum" },
      ])
    )
  );
});

afterEach(() => {
  network.resetHandlers();
  document.body.replaceChildren();
});

const base = { apiKey: "key" };

/**
 * A host wallet on Ethereum that can switch to Optimism and Arbitrum. As a
 * host does, it reports the chain it switched to as `currentChain`.
 */
const hostWallet = () => {
  const host: { element?: HTMLElement } = {};
  const externalProviders = {
    type: "generic",
    currentAddress: "0x0000000000000000000000000000000000000001",
    currentChain: 1,
    supportedChainIds: [1, 10, 42161],
    provider: {
      signMessage: async () => ({ type: "cancelled" as const }),
      switchChain: async (chainId: number) => {
        Object.assign(host.element ?? {}, {
          externalProviders: { ...externalProviders, currentChain: chainId },
        });
      },
      sendTransaction: async () => ({ type: "cancelled" as const }),
    },
  };
  return {
    externalProviders,
    setup: (element: HTMLElement) => {
      host.element = element;
    },
  };
};

const mountWithHostWallet = () => {
  const { externalProviders, setup } = hostWallet();
  return mountYieldWidget({ ...base, externalProviders }, { setup });
};

const chainStates = (events: ReadonlyArray<RecordedEvent>) =>
  events.flatMap((event) =>
    event.type === "yield-chain-state" ? [event.detail] : []
  );

/** The chain states in order, each repeat after a flush dropped. */
const changes = (events: ReadonlyArray<RecordedEvent>) =>
  chainStates(events).filter(
    (state, index, states) =>
      index === 0 || JSON.stringify(state) !== JSON.stringify(states[index - 1])
  );

/** Waits for the wallet to report `selectedChainId`. */
const onChain = (
  widget: Readonly<{ events: ReadonlyArray<RecordedEvent> }>,
  selectedChainId: number
) =>
  expect
    .poll(() => chainStates(widget.events).at(-1)?.selectedChainId)
    .toBe(selectedChainId);

describe("yield-chain-state and switchChain", () => {
  it("reports the wallet's chain, switches it and follows the host wallet", async () => {
    const { externalProviders, setup } = hostWallet();
    const widget = await mountYieldWidget(
      { ...base, externalProviders },
      { setup }
    );
    await onChain(widget, 1);

    await widget.switchChain(10);
    await onChain(widget, 10);
    // The host wallet reports the chains it can switch to now.
    await widget.update({
      externalProviders: {
        ...externalProviders,
        currentChain: 10,
        supportedChainIds: [1, 10],
      },
    });

    await expect
      .poll(() => changes(widget.events))
      .toEqual([
        { selectedChainId: 1, chainIds: [1, 10, 42161] },
        { selectedChainId: 10, chainIds: [1, 10, 42161] },
        { selectedChainId: 10, chainIds: [1, 10] },
      ]);
  });

  it("warns on switchChain to a chain the wallet cannot switch to", async () => {
    const widget = await mountWithHostWallet();
    await onChain(widget, 1);

    await widget.switchChain(137);

    expect(widget.events.at(-1)).toEqual({
      type: "yield-config-warning",
      detail: {
        path: "switchChain",
        message: "137 is not a chain the widget can switch to",
      },
    });
  });

  it("drops a supported chain it does not know with a warning", async () => {
    const { externalProviders, setup } = hostWallet();
    const widget = await mountYieldWidget(
      {
        ...base,
        externalProviders: {
          ...externalProviders,
          supportedChainIds: [1, 10, 324],
        },
      },
      { setup }
    );
    await onChain(widget, 1);

    expect(chainStates(widget.events).at(-1)?.chainIds).toEqual([1, 10]);
    expect(
      widget.events.filter(({ type }) => type.startsWith("yield-config-"))
    ).toEqual([
      {
        type: "yield-config-warning",
        detail: {
          path: "externalProviders.supportedChainIds",
          message: "324 is not a chain the widget supports; entry dropped",
        },
      },
    ]);
    await widget.switchChain(324);
    expect(widget.events.at(-1)).toMatchObject({
      type: "yield-config-warning",
      detail: { path: "switchChain" },
    });
  });

  it("applies the wallet of a rejected update at once, and the rest once the host repairs it", async () => {
    const { externalProviders, setup } = hostWallet();
    const addresses: Array<string> = [];
    const widget = await mountYieldWidget(
      { ...base, language: "en", externalProviders },
      {
        setup,
        listeners: {
          "yield-track": ({ detail }) => {
            if (detail.event === "Connected wallet") {
              addresses.push(detail.properties.address);
            }
          },
        },
      }
    );
    await onChain(widget, 1);

    // A framework writes only the props that changed.
    const second = "0x0000000000000000000000000000000000000002";
    await widget.update({
      language: "de",
      externalProviders: {
        ...externalProviders,
        currentAddress: second,
        currentChain: 10,
      },
    });
    await onChain(widget, 10);
    await expect.poll(() => addresses.at(-1)).toBe(second);
    const language = () =>
      widget.root
        .querySelector(skSelector("data-sk-root"))
        ?.getAttribute("lang");
    expect(language()).toBe("en");

    await widget.update({ language: "fr" });
    expect(language()).toBe("fr");
    expect(
      widget.events.filter(({ type }) => type === "yield-config-error")
    ).toEqual([
      {
        type: "yield-config-error",
        detail: { issues: [{ path: "language", message: "invalid value" }] },
      },
    ]);
  });

  it("disconnects the account an invalid wallet leaves, until a valid one arrives", async () => {
    const { externalProviders, setup } = hostWallet();
    const widget = await mountYieldWidget(
      { ...base, externalProviders },
      { setup }
    );
    const account = () =>
      widget.root.querySelector('[data-testid="wallet-account-trigger"]')
        ?.textContent ?? "";
    await expect.poll(account).toContain("0x00…0001");

    const second = {
      ...externalProviders,
      currentAddress: "0x0000000000000000000000000000000000000002",
    };
    await widget.update({
      externalProviders: { ...second, currentChain: "0x1" },
    });
    await expect.poll(account).toBe("");

    await widget.update({ externalProviders: second });
    await expect.poll(account).toContain("0x00…0002");
    expect(
      widget.events.filter(({ type }) => type === "yield-config-error")
    ).toEqual([
      {
        type: "yield-config-error",
        detail: {
          issues: [
            {
              path: "externalProviders.currentChain",
              message: "invalid value",
            },
          ],
        },
      },
    ]);
  });

  it("keeps the root across a synchronous move", async () => {
    const widget = await mountWithHostWallet();
    await onChain(widget, 1);
    const content = widget.root.firstElementChild;

    document.body
      .appendChild(document.createElement("section"))
      .append(widget.element);
    await settle();
    await widget.switchChain(42161);

    expect(widget.root.firstElementChild).toBe(content);
    await onChain(widget, 42161);
  });

  it("starts a fresh Widget Instance, with its own wallet, when inserted again", async () => {
    const widget = await mountWithHostWallet();
    await onChain(widget, 1);
    await widget.switchChain(10);
    await onChain(widget, 10);

    await widget.unmount();
    const before = chainStates(widget.events).length;
    document.body.append(widget.element);
    await settle();

    // The new instance's wallet reports again where the host wallet is.
    await expect
      .poll(() => chainStates(widget.events).slice(before))
      .toEqual([{ selectedChainId: 10, chainIds: [1, 10, 42161] }]);
  });

  it("keeps the first widget working after refusing a second", async () => {
    const first = await mountWithHostWallet();
    await onChain(first, 1);
    await mountYieldWidget(base);

    await first.switchChain(10);

    await onChain(first, 10);
  });

  it("dispatches the chain state after each flush, changed or not", async () => {
    const widget = await mountWithHostWallet();
    await onChain(widget, 1);
    const before = chainStates(widget.events).length;

    // The host's picker re-reads the state after each of its writes, as
    // `chainModal` was rendered again with each props change.
    await widget.update({ hideGasFee: true });
    await widget.update({ hideGasFee: false });

    expect(chainStates(widget.events).slice(before)).toEqual([
      { selectedChainId: 1, chainIds: [1, 10, 42161] },
      { selectedChainId: 1, chainIds: [1, 10, 42161] },
    ]);
  });
});

const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";

/** The widget's own wallet: a mock wagmi wallet on Ethereum. */
const ownWallet = ({
  canSwitchChain,
}: {
  readonly canSwitchChain: boolean;
}) => {
  let chainId = 1;
  return mockWalletListFactory({
    accounts: [account],
    canSwitchChain,
    requestFn: async ({ method, params }) => {
      switch (method) {
        case "eth_chainId":
          return chainId;
        case "eth_requestAccounts":
        case "eth_accounts":
          return [account];
        case "wallet_switchEthereumChain": {
          const [{ chainId: hex }] = params as [{ chainId: string }];
          chainId = Number.parseInt(hex, 16);
          return null;
        }
        default:
          throw new Error(`unhandled method ${method}`);
      }
    },
  });
};

describe("the widget's own wallet", () => {
  it("reports and switches the chain of a wallet that can switch", async () => {
    const widget = await mountYieldWidget(base, {
      wallets: ownWallet({ canSwitchChain: true }),
    });
    await onChain(widget, 1);

    await widget.switchChain(10);

    await onChain(widget, 10);
  });

  it("keeps its wallet list on a page opened with an old Ledger link", async () => {
    const testPage = window.location.href;
    onTestFinished(() => window.history.replaceState(null, "", testPage));
    window.history.replaceState(
      null,
      "",
      "?embed=true&accountId=js:2:ethereum:0x0000000000000000000000000000000000000001:"
    );

    const widget = await mountYieldWidget(base, {
      wallets: ownWallet({ canSwitchChain: true }),
    });

    await onChain(widget, 1);
  });

  it("reports no chain state for a wallet that cannot switch", async () => {
    const widget = await mountYieldWidget(base, {
      wallets: ownWallet({ canSwitchChain: false }),
    });
    // Connected: the wallet runs the instance's account reads.
    await expect
      .poll(() => widget.root.querySelector(skSelector("data-sk-root")))
      .not.toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(chainStates(widget.events)).toEqual([]);
    await widget.switchChain(1);
    expect(widget.events.at(-1)).toMatchObject({
      type: "yield-config-warning",
      detail: { path: "switchChain" },
    });
  });
});
