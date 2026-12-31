import {
  ChainNotConfiguredError,
  type Connector,
  type CreateConnectorFn,
  createConnector,
  ProviderNotFoundError,
} from "@wagmi/core";
import { Predicate } from "effect";
import {
  type AddEthereumChainParameter,
  type Address,
  type Chain,
  getAddress,
  numberToHex,
  type ProviderConnectInfo,
  type RpcError,
  SwitchChainError,
  type Transport,
  UserRejectedRequestError,
} from "viem";

import type {
  EvmProviderOptions,
  WalletConnectMetadata,
} from "../../platform/wallet-connect-page-clients.ts";
import { walletConnectStoragePrefixes } from "../../platform/wallet-storage.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";

/** The provider events the connector listens to, with their argument. */
export type WalletConnectEvmProviderEvents = {
  readonly connect: ProviderConnectInfo;
  readonly disconnect: Error;
  readonly chainChanged: string;
  readonly accountsChanged: Array<string>;
  readonly session_delete: { readonly topic: string };
  readonly display_uri: string;
};

type ProviderListener = <Event extends keyof WalletConnectEvmProviderEvents>(
  event: Event,
  listener: (args: WalletConnectEvmProviderEvents[Event]) => void
) => unknown;

/**
 * The part of WalletConnect's `EthereumProvider` the connector uses. One
 * provider serves every Widget Instance on the page
 * (`walletConnectPageClients`).
 */
export type WalletConnectEvmProvider = {
  readonly accounts: ReadonlyArray<string>;
  readonly chainId: number;
  readonly session:
    | {
        readonly namespaces: Readonly<
          Record<string, { readonly accounts: ReadonlyArray<string> }>
        >;
      }
    | undefined;
  readonly on: ProviderListener;
  readonly removeListener: ProviderListener;
  readonly connect: (options: {
    optionalChains: Array<number>;
    pairingTopic?: string;
  }) => Promise<void>;
  readonly enable: () => Promise<ReadonlyArray<string>>;
  readonly disconnect: () => Promise<void>;
  readonly request: (args: {
    method: "wallet_switchEthereumChain" | "wallet_addEthereumChain";
    params: Array<object>;
  }) => Promise<unknown>;
};

export type WalletConnectConnectorParameters = {
  readonly projectId: string;
  readonly metadata: WalletConnectMetadata | undefined;
  /** The page's provider for these options; tests pass their own. */
  readonly provider: (
    options: EvmProviderOptions
  ) => Promise<WalletConnectEvmProvider>;
};

// EVM approvals share one provider, separate from other protocols.
const storagePrefix = walletConnectStoragePrefixes.evm;
const namespace = "eip155";

/**
 * The RPC URL a chain's wagmi transport sends to (the first of a fallback
 * transport's), as wagmi's `extractRpcUrls`.
 */
const rpcUrl = (
  chain: Chain,
  transports: Record<number, Transport> | undefined
): string | undefined => {
  const transport: unknown = transports?.[chain.id]?.({ chain });
  const fallback: unknown =
    Predicate.hasProperty(transport, "value") &&
    Predicate.hasProperty(transport.value, "transports") &&
    Array.isArray(transport.value.transports)
      ? transport.value.transports[0]
      : transport;
  const url =
    Predicate.hasProperty(fallback, "value") &&
    Predicate.hasProperty(fallback.value, "url") &&
    Predicate.isString(fallback.value.url)
      ? fallback.value.url
      : "";
  return url === "" ? chain.rpcUrls.default.http[0] : url;
};

const messageOf = (error: unknown) =>
  Predicate.hasProperty(error, "message") && Predicate.isString(error.message)
    ? error.message
    : "";

const userRejected = (cause: unknown) =>
  new UserRejectedRequestError(
    cause instanceof Error ? cause : new Error(messageOf(cause))
  );

/** Remove this instance's provider listeners and prevent setup adding more. */
export type ReleasableListeners = {
  readonly releaseListeners: () => void;
};

type Properties = {
  connect<withCapabilities extends boolean = false>(parameters?: {
    chainId?: number | undefined;
    isReconnecting?: boolean | undefined;
    pairingTopic?: string | undefined;
    withCapabilities?: withCapabilities | boolean | undefined;
  }): Promise<{
    accounts: withCapabilities extends true
      ? ReadonlyArray<{ address: Address }>
      : ReadonlyArray<Address>;
    chainId: number;
  }>;
  getNamespaceChainsIds(): Array<number>;
  getRequestedChainsIds(): Promise<Array<number>>;
  isChainsStale(): Promise<boolean>;
  onConnect(connectInfo: ProviderConnectInfo): void;
  onDisplayUri(uri: string): void;
  onSessionDelete(data: { readonly topic: string }): void;
  setRequestedChainsIds(chains: Array<number>): Promise<void>;
  releaseListeners: ReleasableListeners["releaseListeners"];
  requestedChainsStorageKey: `${string}.requestedChains`;
};
type StorageItem = Record<Properties["requestedChainsStorageKey"], number[]>;

/**
 * wagmi's `walletConnect` connector (`@wagmi/connectors` 8.2.5) over a given
 * provider rather than one it initializes, so Widget Instances share the
 * page's. Every connector this factory creates shares its listeners, as
 * wagmi's do; `releaseListeners` removes only those.
 */
export type WalletConnectConnectorFn = CreateConnectorFn<
  WalletConnectEvmProvider,
  Properties,
  StorageItem
>;

export const walletConnectConnector = (
  parameters: WalletConnectConnectorParameters
): WalletConnectConnectorFn => {
  let provider_: WalletConnectEvmProvider | undefined;
  let providerPromise: Promise<WalletConnectEvmProvider | undefined>;
  let released = false;

  let accountsChanged: Connector["onAccountsChanged"] | undefined;
  let chainChanged: Connector["onChainChanged"] | undefined;
  let connect: Properties["onConnect"] | undefined;
  let displayUri: Properties["onDisplayUri"] | undefined;
  let sessionDelete: Properties["onSessionDelete"] | undefined;
  let disconnect: Connector["onDisconnect"] | undefined;

  // A released instance's connectors must not listen again: an init still
  // in flight would otherwise attach them to the shared provider.
  const listen: ProviderListener = (event, listener) =>
    released ? undefined : provider_?.on(event, listener);

  const releaseListeners: ReleasableListeners["releaseListeners"] = () => {
    released = true;
    const provider = provider_;
    if (accountsChanged)
      provider?.removeListener("accountsChanged", accountsChanged);
    if (chainChanged) provider?.removeListener("chainChanged", chainChanged);
    if (connect) provider?.removeListener("connect", connect);
    if (displayUri) provider?.removeListener("display_uri", displayUri);
    if (sessionDelete)
      provider?.removeListener("session_delete", sessionDelete);
    if (disconnect) provider?.removeListener("disconnect", disconnect);
    accountsChanged = undefined;
    chainChanged = undefined;
    connect = undefined;
    displayUri = undefined;
    sessionDelete = undefined;
    disconnect = undefined;
  };

  return createConnector<WalletConnectEvmProvider, Properties, StorageItem>(
    (config) => ({
      id: "walletConnect",
      name: "WalletConnect",
      type: "walletConnect",
      releaseListeners,
      async setup() {
        const provider = await this.getProvider().catch(() => null);
        if (!provider) return;
        if (!connect) {
          connect = this.onConnect.bind(this);
          listen("connect", connect);
        }
        if (!sessionDelete) {
          sessionDelete = this.onSessionDelete.bind(this);
          listen("session_delete", sessionDelete);
        }
      },
      async connect({
        chainId,
        withCapabilities,
        ...rest
      }: Parameters<Properties["connect"]>[0] = {}) {
        try {
          const provider = await this.getProvider();
          if (!displayUri) {
            displayUri = this.onDisplayUri;
            listen("display_uri", displayUri);
          }

          const storedChainId = (await config.storage?.getItem("state"))
            ?.chainId;
          const targetChainId =
            chainId ??
            config.chains.find((chain) => chain.id === storedChainId)?.id ??
            config.chains[0]?.id;
          if (!targetChainId) throw new Error("No chains found on connector.");

          const isChainsStale = await this.isChainsStale();
          // An active session with stale chains is ended first.
          if (provider.session && isChainsStale) await provider.disconnect();

          // Without an active session, or with stale chains, connect.
          if (!provider.session || isChainsStale) {
            const optionalChains = config.chains
              .filter((chain) => chain.id !== targetChainId)
              .map((optionalChain) => optionalChain.id);
            await provider.connect({
              optionalChains: [targetChainId, ...optionalChains],
              ...("pairingTopic" in rest && rest.pairingTopic !== undefined
                ? { pairingTopic: rest.pairingTopic }
                : {}),
            });
            await this.setRequestedChainsIds(config.chains.map((x) => x.id));
          }

          // The session's chains are authorized: enable the required one.
          const accounts = (await provider.enable()).map((x) => getAddress(x));

          const currentChainId = await this.getChainId();
          const switchedChainId =
            chainId && currentChainId !== chainId
              ? ((
                  await this.switchChain?.({ chainId }).catch(
                    (error: RpcError) => {
                      if (
                        error.code === UserRejectedRequestError.code &&
                        messageOf(error.cause) !==
                          "Missing or invalid. request() method: wallet_addEthereumChain"
                      )
                        throw error;
                      return { id: currentChainId };
                    }
                  )
                )?.id ?? currentChainId)
              : currentChainId;

          if (displayUri) {
            provider.removeListener("display_uri", displayUri);
            displayUri = undefined;
          }
          if (connect) {
            provider.removeListener("connect", connect);
            connect = undefined;
          }
          if (!accountsChanged) {
            accountsChanged = this.onAccountsChanged.bind(this);
            listen("accountsChanged", accountsChanged);
          }
          if (!chainChanged) {
            chainChanged = this.onChainChanged.bind(this);
            listen("chainChanged", chainChanged);
          }
          if (!disconnect) {
            disconnect = this.onDisconnect.bind(this);
            listen("disconnect", disconnect);
          }
          if (!sessionDelete) {
            sessionDelete = this.onSessionDelete.bind(this);
            listen("session_delete", sessionDelete);
          }

          return wagmiConnectResult(
            withCapabilities,
            accounts,
            switchedChainId
          );
        } catch (error) {
          if (
            /(user rejected|connection request reset)/i.test(messageOf(error))
          )
            throw userRejected(error);
          throw error;
        }
      },
      async disconnect() {
        const provider = await this.getProvider();
        try {
          await provider.disconnect();
        } catch (error) {
          if (!/No matching key/i.test(messageOf(error))) throw error;
        } finally {
          if (chainChanged) {
            provider.removeListener("chainChanged", chainChanged);
            chainChanged = undefined;
          }
          if (disconnect) {
            provider.removeListener("disconnect", disconnect);
            disconnect = undefined;
          }
          if (!connect) {
            connect = this.onConnect.bind(this);
            listen("connect", connect);
          }
          if (accountsChanged) {
            provider.removeListener("accountsChanged", accountsChanged);
            accountsChanged = undefined;
          }
          if (sessionDelete) {
            provider.removeListener("session_delete", sessionDelete);
            sessionDelete = undefined;
          }
          await this.setRequestedChainsIds([]);
        }
      },
      async getAccounts() {
        const provider = await this.getProvider();
        return provider.accounts.map((x) => getAddress(x));
      },
      async getProvider({
        chainId,
      }: Parameters<Connector["getProvider"]>[0] = {}) {
        const initProvider = async () => {
          const chains = config.chains.map((chain) => chain.id);
          if (chains.length === 0) return undefined;
          return parameters.provider({
            storagePrefix,
            projectId: parameters.projectId,
            metadata: parameters.metadata,
            chains,
            rpcMap: Object.fromEntries(
              config.chains.flatMap((chain) => {
                const url = rpcUrl(chain, config.transports);
                return url === undefined ? [] : [[chain.id, url]];
              })
            ),
          });
        };
        if (!provider_) {
          providerPromise ??= initProvider();
          provider_ = await providerPromise;
        }
        // Without chains there is no provider.
        if (!provider_) throw new ProviderNotFoundError();
        if (chainId) await this.switchChain?.({ chainId });
        return provider_;
      },
      async getChainId() {
        const provider = await this.getProvider();
        return provider.chainId;
      },
      async isAuthorized() {
        try {
          const [accounts, provider] = await Promise.all([
            this.getAccounts(),
            this.getProvider(),
          ]);
          // Without an account on the session, the connector is unauthorized.
          if (!accounts.length) return false;
          // So it is with stale chains on the session.
          const isChainsStale = await this.isChainsStale();
          if (isChainsStale && provider.session) {
            await provider.disconnect().catch(() => {});
            return false;
          }
          return true;
        } catch {
          return false;
        }
      },
      async switchChain({
        addEthereumChainParameter,
        chainId,
      }: Parameters<NonNullable<Connector["switchChain"]>>[0]) {
        const provider = await this.getProvider();

        const chain = config.chains.find((x) => x.id === chainId);
        if (!chain) throw new SwitchChainError(new ChainNotConfiguredError());

        let listener: (change: {
          chainId?: number | undefined;
        }) => void = () => {};
        // A Promise constructor: `Promise.withResolvers` is above the browser
        // floor (Safari 17.4, Chrome 119).
        // @effect-diagnostics-next-line newPromise:off
        const changed = new Promise<void>((resolve) => {
          listener = (change) => {
            if (change.chainId === chainId) {
              config.emitter.off("change", listener);
              resolve();
            }
          };
        });
        try {
          config.emitter.on("change", listener);
          await Promise.all([
            changed,
            provider.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: numberToHex(chainId) }],
            }),
          ]);
          const requestedChains = await this.getRequestedChainsIds();
          await this.setRequestedChainsIds([...requestedChains, chainId]);
          return chain;
        } catch (error) {
          config.emitter.off("change", listener);
          if (/(user rejected)/i.test(messageOf(error)))
            throw userRejected(error);

          // The chain may not be added to the wallet yet.
          try {
            const addEthereumChain = {
              blockExplorerUrls:
                addEthereumChainParameter?.blockExplorerUrls ??
                (chain.blockExplorers?.default.url
                  ? [chain.blockExplorers.default.url]
                  : []),
              chainId: numberToHex(chainId),
              chainName: addEthereumChainParameter?.chainName ?? chain.name,
              iconUrls: addEthereumChainParameter?.iconUrls,
              nativeCurrency:
                addEthereumChainParameter?.nativeCurrency ??
                chain.nativeCurrency,
              rpcUrls: addEthereumChainParameter?.rpcUrls?.length
                ? addEthereumChainParameter.rpcUrls
                : [...chain.rpcUrls.default.http],
            } satisfies AddEthereumChainParameter;
            await provider.request({
              method: "wallet_addEthereumChain",
              params: [addEthereumChain],
            });
            const requestedChains = await this.getRequestedChainsIds();
            await this.setRequestedChainsIds([...requestedChains, chainId]);
            return chain;
          } catch (addError) {
            throw userRejected(addError);
          }
        }
      },
      onAccountsChanged(accounts) {
        if (accounts.length === 0) this.onDisconnect();
        else
          config.emitter.emit("change", {
            accounts: accounts.map((x) => getAddress(x)),
          });
      },
      onChainChanged(chain) {
        config.emitter.emit("change", { chainId: Number(chain) });
      },
      // Only the provider, once it is set, calls the listeners below.
      onConnect(connectInfo) {
        config.emitter.emit("connect", {
          accounts: (provider_?.accounts ?? []).map((x) => getAddress(x)),
          chainId: Number(connectInfo.chainId),
        });
      },
      onDisconnect() {
        void this.setRequestedChainsIds([]);
        config.emitter.emit("disconnect");

        const provider = provider_;
        if (!provider) return;
        if (accountsChanged) {
          provider.removeListener("accountsChanged", accountsChanged);
          accountsChanged = undefined;
        }
        if (chainChanged) {
          provider.removeListener("chainChanged", chainChanged);
          chainChanged = undefined;
        }
        if (disconnect) {
          provider.removeListener("disconnect", disconnect);
          disconnect = undefined;
        }
        if (sessionDelete) {
          provider.removeListener("session_delete", sessionDelete);
          sessionDelete = undefined;
        }
        if (!connect) {
          connect = this.onConnect.bind(this);
          listen("connect", connect);
        }
      },
      onDisplayUri(uri) {
        config.emitter.emit("message", { type: "display_uri", data: uri });
      },
      onSessionDelete() {
        this.onDisconnect();
      },
      getNamespaceChainsIds() {
        return (
          provider_?.session?.namespaces[namespace]?.accounts.map((account) =>
            Number.parseInt(account.split(":")[1] ?? "", 10)
          ) ?? []
        );
      },
      async getRequestedChainsIds() {
        return (
          (await config.storage?.getItem(this.requestedChainsStorageKey)) ?? []
        );
      },
      /**
       * Whether the configured chains differ from those the WalletConnect
       * session was requested for: a chain added since has not been approved
       * or rejected by the wallet, so the session is revalidated by
       * connecting again.
       */
      async isChainsStale() {
        const connectorChains = config.chains.map((x) => x.id);
        const namespaceChains = this.getNamespaceChainsIds();
        if (
          namespaceChains.length &&
          !namespaceChains.some((id) => connectorChains.includes(id))
        )
          return false;

        const requestedChains = await this.getRequestedChainsIds();
        return !connectorChains.every((id) => requestedChains.includes(id));
      },
      async setRequestedChainsIds(chains) {
        await config.storage?.setItem(this.requestedChainsStorageKey, chains);
      },
      get requestedChainsStorageKey() {
        return `${this.id}.requestedChains` as const;
      },
    })
  );
};
