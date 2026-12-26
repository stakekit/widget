/**
 * Ledger Live desktop, offline: the page opens with `?embed`, and Ledger
 * Live's Electron webview answers the Wallet API's JSON-RPC requests. The
 * Widget's Ledger Live connector sends through `window.ElectronWebview` and
 * reads replies as `message` events on `window`, so both directions stay in
 * the test page.
 */
import { onTestFinished } from "vitest";

declare global {
  interface Window {
    /** Ledger Live desktop's webview bridge, read by the Wallet API client. */
    ElectronWebview?: { readonly postMessage: (message: string) => void };
  }
}

export type LedgerLiveAccount = {
  readonly id: string;
  readonly address: string;
  /** A Ledger currency id, such as `avalanche_c_chain`. */
  readonly currency: string;
  /** In the currency's base units. */
  readonly balance: string;
};

type RpcRequest = {
  readonly id?: string;
  readonly method: string;
  readonly params?: unknown;
};

/** Ledger currencies of the EVM family the journeys connect on. */
const evmCurrencies = [
  { id: "ethereum", ticker: "ETH", name: "Ethereum" },
  { id: "avalanche_c_chain", ticker: "AVAX", name: "Avalanche C-Chain" },
].map((currency) => ({
  ...currency,
  type: "CryptoCurrency",
  family: "ethereum",
  color: "#000000",
  decimals: 18,
}));

/**
 * Opens the test page as Ledger Live's dapp browser on desktop until the test
 * ends. Mount the Widget afterwards: it reads `?embed` once, at mount.
 */
export const openInLedgerLiveDesktop = ({
  accounts,
  transactionHash,
}: {
  readonly accounts: ReadonlyArray<LedgerLiveAccount>;
  /** What Ledger Live answers once it has signed and broadcast. */
  readonly transactionHash: string;
}) => {
  const requests: Array<RpcRequest> = [];
  const results: Record<string, (params: unknown) => unknown> = {
    "currency.list": () => ({ currencies: evmCurrencies }),
    "account.list": () => ({
      rawAccounts: accounts.map((account) => ({
        ...account,
        name: account.id,
        spendableBalance: account.balance,
        blockHeight: 1,
        lastSyncDate: "2026-01-01T00:00:00.000Z",
      })),
    }),
    "transaction.signAndBroadcast": () => ({ transactionHash }),
  };
  const reply = (response: object) =>
    window.dispatchEvent(
      new MessageEvent("message", {
        data: JSON.stringify({ jsonrpc: "2.0", ...response }),
      })
    );

  window.ElectronWebview = {
    postMessage: (message) => {
      const request = JSON.parse(message) as RpcRequest;
      requests.push(request);
      // Notifications carry no id and get no reply.
      if (request.id === undefined) return;
      const id = request.id;
      const result = results[request.method];
      // Replies arrive asynchronously, as they do from the webview.
      setTimeout(() =>
        reply(
          result
            ? { id, result: result(request.params) }
            : {
                id,
                error: { code: -32601, message: `${request.method} not found` },
              }
        )
      );
    },
  };

  const testPage = window.location.href;
  const embedded = new URL(testPage);
  embedded.searchParams.set("embed", "true");
  window.history.replaceState(window.history.state, "", embedded);

  onTestFinished(() => {
    window.history.replaceState(window.history.state, "", testPage);
    delete window.ElectronWebview;
  });

  return { requests };
};
