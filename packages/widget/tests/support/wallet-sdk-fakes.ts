/**
 * Fakes of the wallet SDKs that own a page-wide transport or their own UI,
 * and the pieces they share with the other fake wallets. Module mocks import
 * this file, so it imports no wallet code.
 */

/** Answers with `value` until the wallet declines. */
export const makeAnswer = () => {
  let refusal: { readonly cause: unknown } | undefined;
  let requests = 0;
  let approval = Promise.resolve();
  const asked = Promise.withResolvers<void>();
  return {
    /** How often the wallet was asked. */
    requests: () => requests,
    decline: (cause: unknown) => {
      refusal = { cause };
    },
    /** Leaves requests waiting for the user until `approve`. */
    hold: () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      approval = promise;
      return { asked: asked.promise, approve: resolve };
    },
    give: async <A>(value: A): Promise<A> => {
      requests += 1;
      asked.resolve();
      await approval;
      if (refusal) throw refusal.cause;
      return value;
    },
  };
};

export type Listener = (...args: ReadonlyArray<unknown>) => void;

/** The `on`/`off` events of an injected provider. */
export const makeEvents = () => {
  const listeners = new Map<string, Set<Listener>>();
  const of = (event: string) => {
    const existing = listeners.get(event) ?? new Set<Listener>();
    listeners.set(event, existing);
    return existing;
  };
  return {
    on: (event: string, listener: Listener) => {
      of(event).add(listener);
    },
    off: (event: string, listener: Listener) => {
      of(event).delete(listener);
    },
    emit: (event: string, ...args: ReadonlyArray<unknown>) => {
      for (const listener of Array.from(of(event))) listener(...args);
    },
    count: () =>
      [...listeners.values()].reduce((total, { size }) => total + size, 0),
  };
};

/** Stands in for `MutationObserver` on a page no wallet SDK adds nodes to. */
export class StillPageObserver {
  observe() {}
  disconnect() {}
}

/** The account every fake EVM wallet starts on. */
export const evmAccount = "0x1111111111111111111111111111111111111111";
export const evmHash = `0x${"ab".repeat(32)}`;

/** What the fake Safe Apps SDK answers; the contract mocks the SDK with it. */
export const safeApp = {
  answer: makeAnswer(),
  reset: () => {
    safeApp.answer = makeAnswer();
  },
};

/** Stands in for `@safe-global/safe-apps-sdk`'s client in the Safe's frame. */
export class FakeSafeAppsSdk {
  readonly safe = {
    getInfo: async () => ({ safeAddress: evmAccount, chainId: 1 }),
  };
  readonly txs = {
    send: () => safeApp.answer.give({ safeTxHash: "0xsafe" }),
    getBySafeTxHash: async () => ({ txHash: evmHash, txStatus: "SUCCESS" }),
  };
}

/** The Tron app on a Ledger; the contract gives it to the real adapter. */
export const tronLedger = {
  access: makeAnswer(),
  answer: makeAnswer(),
  account: "",
  reset: (account: string) => {
    tronLedger.access = makeAnswer();
    tronLedger.answer = makeAnswer();
    tronLedger.account = account;
  },
};

/** Stands in for the adapter's own `LedgerWallet`, over WebHID. */
export class FakeTronLedgerWallet {
  address = "";
  readonly connect = async () => {
    this.address = await tronLedger.access.give(tronLedger.account);
  };
  readonly disconnect = () => {
    this.address = "";
  };
  readonly signTransaction = (transaction: object) =>
    tronLedger.answer.give({ ...transaction, signature: ["07".repeat(65)] });
}

/** What TonConnect's UI SDK does; the contract mocks the SDK with it. */
export const tonConnect = {
  answer: makeAnswer(),
  status: makeEvents(),
  reset: () => {
    tonConnect.answer = makeAnswer();
    tonConnect.status = makeEvents();
  },
};

/**
 * Stands in for `TonConnect`, whose session the UI sends requests through. It
 * has none stored.
 */
export class FakeTonConnect {
  async restoreConnection() {}
  sendTransaction(_request: object, _options?: unknown) {
    return tonConnect.answer.give({ boc: "te6cckEBAQEAAgAAAEysuc0=" });
  }
}

/** Stands in for `TonConnectUI`: a wallet connects as soon as it is asked. */
export class FakeTonConnectUi {
  private readonly connector: FakeTonConnect;
  constructor(options: { readonly connector: FakeTonConnect }) {
    this.connector = options.connector;
  }
  readonly modalState = { status: "closed" };
  readonly openModal = async () => {
    // The wallet answers after the connector waits for it.
    setTimeout(() => {
      tonConnect.status.emit("status", {
        account: { address: `0:${"11".repeat(32)}`, chain: "-239" },
      });
    }, 0);
  };
  readonly sendTransaction = (request: object) =>
    this.connector.sendTransaction(request);
  onStatusChange(listener: Listener) {
    const { status } = tonConnect;
    status.on("status", listener);
    return () => status.off("status", listener);
  }
  onModalStateChange(listener: Listener) {
    const { status } = tonConnect;
    status.on("modal", listener);
    return () => status.off("modal", listener);
  }
  // As the SDK does, a disconnect asked by the page reports its status too.
  async disconnect() {
    tonConnect.status.emit("status", null);
  }
}
