import {
  BaseMessageSignerWalletAdapter,
  isVersionedTransaction,
  WalletAdapterNetwork,
  WalletConnectionError,
  WalletDisconnectionError,
  type WalletName,
  WalletNotConnectedError,
  WalletNotReadyError,
  WalletReadyState,
  WalletSignMessageError,
  WalletSignTransactionError,
} from "@solana/wallet-adapter-base";
import {
  PublicKey,
  Transaction,
  type TransactionVersion,
  VersionedTransaction,
} from "@solana/web3.js";
import base58 from "bs58";
import { Effect, Schema } from "effect";

import { makeWalletConnectAttempts } from "../platform/wallet-connect-attempts.ts";
import {
  CaipChainId,
  caipAddresses,
  type WalletConnectProtocol,
  type WalletConnectSession,
} from "../platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "./effect-runner.ts";

const SignedTransaction = Schema.Union([
  Schema.Struct({ transaction: Schema.String }),
  Schema.Struct({ signature: Schema.String }),
]);
const Signature = Schema.Struct({ signature: Schema.String });
const SignedTransactions = Schema.Struct({
  transactions: Schema.Array(Schema.String),
});

const solanaMethods = [
  "solana_signTransaction",
  "solana_signMessage",
  "solana_signAllTransactions",
  "solana_signAndSendTransaction",
];

const decodeChainId = Schema.decodeSync(CaipChainId);
const mainnetChains = [
  decodeChainId("solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"),
  decodeChainId("solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ"),
] as const;
const devnetChains = [
  decodeChainId("solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"),
  decodeChainId("solana:8E9rvCKLFQia2Y35HXjjpWzj8weVo44K"),
] as const;

type Options = {
  readonly network: WalletAdapterNetwork.Mainnet | WalletAdapterNetwork.Devnet;
  readonly walletConnectProtocol: WalletConnectProtocol;
  readonly runWalletEffect: RunWalletEffect;
};

const serialize = (transaction: Transaction | VersionedTransaction) =>
  Buffer.from(
    isVersionedTransaction(transaction)
      ? transaction.serialize()
      : transaction.serialize({
          requireAllSignatures: false,
          verifySignatures: false,
        })
  ).toString("base64");

const deserialize = <T extends Transaction | VersionedTransaction>(
  serialized: string,
  original: T
): T => {
  const bytes = Buffer.from(serialized, "base64");
  // The request's transaction version determines the response's concrete type.
  const deserialized = isVersionedTransaction(original)
    ? VersionedTransaction.deserialize(bytes)
    : Transaction.from(bytes);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- @solana/wallet-adapter-base declares signTransaction generic over T; the response has the request's concrete class, which TypeScript cannot relate to T
  return deserialized as T;
};

export class WalletConnectSolanaAdapter extends BaseMessageSignerWalletAdapter {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- @solana/wallet-adapter-base brands WalletName and exposes no constructor for it; adapters declare their name by assertion
  readonly name = "WalletConnect" as WalletName<"WalletConnect">;
  readonly url = "https://walletconnect.org";
  readonly icon =
    "data:image/svg+xml;base64,PHN2ZyBoZWlnaHQ9IjE4NSIgdmlld0JveD0iMCAwIDMwMCAxODUiIHdpZHRoPSIzMDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0ibTYxLjQzODU0MjkgMzYuMjU2MjYxMmM0OC45MTEyMjQxLTQ3Ljg4ODE2NjMgMTI4LjIxMTk4NzEtNDcuODg4MTY2MyAxNzcuMTIzMjA5MSAwbDUuODg2NTQ1IDUuNzYzNDE3NGMyLjQ0NTU2MSAyLjM5NDQwODEgMi40NDU1NjEgNi4yNzY1MTEyIDAgOC42NzA5MjA0bC0yMC4xMzY2OTUgMTkuNzE1NTAzYy0xLjIyMjc4MSAxLjE5NzIwNTEtMy4yMDUzIDEuMTk3MjA1MS00LjQyODA4MSAwbC04LjEwMDU4NC03LjkzMTE0NzljLTM0LjEyMTY5Mi0zMy40MDc5ODE3LTg5LjQ0Mzg4Ni0zMy40MDc5ODE3LTEyMy41NjU1Nzg4IDBsLTguNjc1MDU2MiA4LjQ5MzYwNTFjLTEuMjIyNzgxNiAxLjE5NzIwNDEtMy4yMDUzMDEgMS4xOTcyMDQxLTQuNDI4MDgwNiAwbC0yMC4xMzY2OTQ5LTE5LjcxNTUwMzFjLTIuNDQ1NTYxMi0yLjM5NDQwOTItMi40NDU1NjEyLTYuMjc2NTEyMiAwLTguNjcwOTIwNHptMjE4Ljc2Nzc5NjEgNDAuNzczNzQ0OSAxNy45MjE2OTcgMTcuNTQ2ODk3YzIuNDQ1NTQ5IDIuMzk0Mzk2OSAyLjQ0NTU2MyA2LjI3NjQ3NjkuMDAwMDMxIDguNjcwODg5OWwtODAuODEwMTcxIDc5LjEyMTEzNGMtMi40NDU1NDQgMi4zOTQ0MjYtNi40MTA1ODIgMi4zOTQ0NTMtOC44NTYxNi4wMDAwNjItLjAwMDAxLS4wMDAwMS0uMDAwMDIyLS4wMDAwMjItLjAwMDAzMi0uMDAwMDMybC01Ny4zNTQxNDMtNTYuMTU0NTcyYy0uNjExMzktLjU5ODYwMi0xLjYwMjY1LS41OTg2MDItMi4yMTQwNCAwLS4wMDAwMDQuMDAwMDA0LS4wMDAwMDcuMDAwMDA4LS4wMDAwMTEuMDAwMDExbC01Ny4zNTI5MjEyIDU2LjE1NDUzMWMtMi40NDU1MzY4IDIuMzk0NDMyLTYuNDEwNTc1NSAyLjM5NDQ3Mi04Ljg1NjE2MTIuMDAwMDg3LS4wMDAwMTQzLS4wMDAwMTQtLjAwMDAyOTYtLjAwMDAyOC0uMDAwMDQ0OS0uMDAwMDQ0bC04MC44MTI0MTk0My03OS4xMjIxODVjLTIuNDQ1NTYwMjEtMi4zOTQ0MDgtMi40NDU1NjAyMS02LjI3NjUxMTUgMC04LjY3MDkxOTdsMTcuOTIxNzI5NjMtMTcuNTQ2ODY3M2MyLjQ0NTU2MDItMi4zOTQ0MDgyIDYuNDEwNTk4OS0yLjM5NDQwODIgOC44NTYxNjAyIDBsNTcuMzU0OTc3NSA1Ni4xNTUzNTdjLjYxMTM5MDguNTk4NjAyIDEuNjAyNjQ5LjU5ODYwMiAyLjIxNDAzOTggMCAuMDAwMDA5Mi0uMDAwMDA5LjAwMDAxNzQtLjAwMDAxNy4wMDAwMjY1LS4wMDAwMjRsNTcuMzUyMTAzMS01Ni4xNTUzMzNjMi40NDU1MDUtMi4zOTQ0NjMzIDYuNDEwNTQ0LTIuMzk0NTUzMSA4Ljg1NjE2MS0uMDAwMi4wMDAwMzQuMDAwMDMzNi4wMDAwNjguMDAwMDY3My4wMDAxMDEuMDAwMTAxbDU3LjM1NDkwMiA1Ni4xNTU0MzJjLjYxMTM5LjU5ODYwMSAxLjYwMjY1LjU5ODYwMSAyLjIxNDA0IDBsNTcuMzUzOTc1LTU2LjE1NDMyNDljMi40NDU1NjEtMi4zOTQ0MDkyIDYuNDEwNTk5LTIuMzk0NDA5MiA4Ljg1NjE2IDB6IiBmaWxsPSIjM2I5OWZjIi8+PC9zdmc+";
  readonly supportedTransactionVersions: ReadonlySet<TransactionVersion> =
    new Set(["legacy", 0]);
  readonly readyState =
    typeof window === "undefined"
      ? WalletReadyState.Unsupported
      : WalletReadyState.Loadable;

  private key: PublicKey | null = null;
  private session: WalletConnectSession | undefined;
  private chainId: CaipChainId | undefined;
  private connectingPromise: Promise<void> | undefined;
  private unsubscribe: (() => void) | undefined;
  private readonly attempts = makeWalletConnectAttempts(
    () => new WalletNotConnectedError()
  );

  constructor(private readonly options: Options) {
    super();
  }

  get publicKey() {
    return this.key;
  }

  get connecting() {
    return this.connectingPromise !== undefined;
  }

  private get chains(): readonly [CaipChainId, ...CaipChainId[]] {
    return this.options.network === WalletAdapterNetwork.Mainnet
      ? mainnetChains
      : devnetChains;
  }

  /** The first account on a configured chain whose address is a public key. */
  private account(session: WalletConnectSession) {
    for (const chainId of this.chains) {
      for (const address of caipAddresses(session.accounts, chainId)) {
        const bytes = base58.decodeUnsafe(address);
        if (bytes?.length === 32) {
          return { chainId, publicKey: new PublicKey(bytes) };
        }
      }
    }
    return undefined;
  }

  private get restoredSession() {
    return this.options.walletConnectProtocol
      .sessions("solana")
      .pipe(
        Effect.map((sessions) =>
          sessions.find((session) => this.account(session) !== undefined)
        )
      );
  }

  private release() {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.session = undefined;
    this.chainId = undefined;
    this.key = null;
  }

  /** The wallet changed the session's accounts, or ended it. */
  private moveTo(session: WalletConnectSession | undefined) {
    const account = session && this.account(session);
    if (!account) {
      this.release();
      this.emit("disconnect");
      return;
    }
    this.session = session;
    this.chainId = account.chainId;
    this.key = account.publicKey;
    // The adapters announce another account as a new connect.
    this.emit("connect", account.publicKey);
  }

  connect(): Promise<void> {
    if (
      this.attempts.isClosed() ||
      this.readyState !== WalletReadyState.Loadable
    ) {
      return Promise.reject(new WalletNotReadyError());
    }
    if (this.connected) return Promise.resolve();
    if (this.connectingPromise !== undefined) return this.connectingPromise;
    const protocol = this.options.walletConnectProtocol;
    const connecting: Promise<void> = this.options
      .runWalletEffect(
        this.attempts.run(
          protocol
            .connect({
              namespace: "solana",
              chains: this.chains,
              requiredMethods: [],
              optionalMethods: solanaMethods,
              events: ["accountsChanged"],
              reuse: (sessions) =>
                sessions.find((session) => this.account(session) !== undefined),
            })
            .pipe(
              Effect.flatMap((session) => {
                const account = this.account(session);
                if (!account) {
                  return Effect.fail(
                    new WalletConnectionError("No Solana account approved")
                  );
                }
                this.release();
                this.session = session;
                this.chainId = account.chainId;
                this.key = account.publicKey;
                this.unsubscribe = protocol.subscribe(session.topic, {
                  onAccounts: (accounts) =>
                    this.moveTo({ ...session, accounts }),
                  onEnded: () => this.moveTo(undefined),
                });
                this.emit("connect", account.publicKey);
                return Effect.void;
              })
            )
        )
      )
      .finally(() => {
        // A disconnect may have released this slot for a newer connect.
        if (this.connectingPromise === connecting) {
          this.connectingPromise = undefined;
        }
      });
    this.connectingPromise = connecting;
    return connecting;
  }

  override async autoConnect(): Promise<void> {
    if (this.attempts.isClosed()) throw new WalletNotReadyError();
    if (await this.options.runWalletEffect(this.restoredSession)) {
      await this.connect();
    }
  }

  async disconnect(): Promise<void> {
    this.connectingPromise = undefined;
    try {
      await this.options.runWalletEffect(
        this.attempts.interrupt.pipe(
          Effect.andThen(() => {
            const topic = this.session?.topic;
            this.release();
            // Before the relay answers: by then the adapter can hold a newer
            // session.
            this.emit("disconnect");
            return topic
              ? this.options.walletConnectProtocol.disconnect(topic)
              : Effect.void;
          })
        )
      );
    } catch (cause) {
      this.emit(
        "error",
        new WalletDisconnectionError(
          cause instanceof Error ? cause.message : undefined,
          cause
        )
      );
    }
  }

  private supports(method: string) {
    return this.session?.methods.includes(method) ?? false;
  }

  private request<A>(
    method: string,
    params: unknown,
    response: Schema.Decoder<A>
  ): Promise<A> {
    if (!this.session || !this.chainId || !this.key) {
      throw new WalletNotConnectedError();
    }
    if (!this.supports(method))
      throw new Error(`Wallet does not support ${method}`);
    return this.options.runWalletEffect(
      this.options.walletConnectProtocol.request({
        topic: this.session.topic,
        chainId: this.chainId,
        method,
        params,
        response,
      })
    );
  }

  async signTransaction<T extends Transaction | VersionedTransaction>(
    transaction: T
  ): Promise<T> {
    try {
      const publicKey = this.key;
      if (!publicKey) throw new WalletNotConnectedError();
      const response = await this.request(
        "solana_signTransaction",
        {
          // oxlint-disable-next-line typescript/no-misused-spread -- WalletConnect's legacy Solana params carry the Transaction's own fields beside its serialized form; its prototype methods are not params
          ...(isVersionedTransaction(transaction) ? {} : transaction),
          transaction: serialize(transaction),
        },
        SignedTransaction
      );
      if ("transaction" in response)
        return deserialize(response.transaction, transaction);
      transaction.addSignature(
        publicKey,
        Buffer.from(base58.decode(response.signature))
      );
      return transaction;
    } catch (cause) {
      return this.signingError(cause);
    }
  }

  override async signAllTransactions<
    T extends Transaction | VersionedTransaction,
  >(transactions: T[]): Promise<T[]> {
    if (!this.key) return this.signingError(new WalletNotConnectedError());
    if (!this.supports("solana_signAllTransactions")) {
      return Promise.all(
        transactions.map((transaction) => this.signTransaction(transaction))
      );
    }
    try {
      const response = await this.request(
        "solana_signAllTransactions",
        { transactions: transactions.map(serialize) },
        SignedTransactions
      );
      if (response.transactions.length !== transactions.length) {
        throw new Error(
          "Wallet returned a different number of signed transactions"
        );
      }
      return transactions.map((transaction, index) => {
        const signed = response.transactions[index];
        if (signed === undefined) {
          throw new Error(`Wallet returned no signed transaction ${index}`);
        }
        return deserialize(signed, transaction);
      });
    } catch (cause) {
      return this.signingError(cause);
    }
  }

  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    try {
      if (!this.key) throw new WalletNotConnectedError();
      const response = await this.request(
        "solana_signMessage",
        { pubkey: this.key.toBase58(), message: base58.encode(message) },
        Signature
      );
      return base58.decode(response.signature);
    } catch (cause) {
      const error =
        cause instanceof WalletNotConnectedError
          ? cause
          : new WalletSignMessageError(
              cause instanceof Error ? cause.message : undefined,
              cause
            );
      this.emit("error", error);
      throw error;
    }
  }

  async signAndSendTransaction(
    transaction: Transaction | VersionedTransaction
  ): Promise<string> {
    try {
      const response = await this.request(
        "solana_signAndSendTransaction",
        { transaction: serialize(transaction) },
        Signature
      );
      return response.signature;
    } catch (cause) {
      return this.signingError(cause);
    }
  }

  private signingError(cause: unknown): never {
    const error =
      cause instanceof WalletNotConnectedError
        ? cause
        : new WalletSignTransactionError(
            cause instanceof Error ? cause.message : undefined,
            cause
          );
    this.emit("error", error);
    throw error;
  }

  destroy(): void {
    void this.options.runWalletEffect(this.attempts.close);
    this.connectingPromise = undefined;
    this.release();
    this.removeAllListeners();
    // Persisted sessions belong to the shared WalletConnect protocol.
  }
}
