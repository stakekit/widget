import type { Connector, CreateConnectorFn } from "@wagmi/core";
import { createConnector } from "@wagmi/core";
import { Array as EArray, Effect, Equal, Option, type Stream } from "effect";
import type { Chain } from "viem/chains";

import { addressIdentity } from "../../../../../domain/identity/identifiers.ts";
import { isHostWalletChainId } from "../../../../../domain/wallet/host-wallet-network.ts";
import type { WalletRoutingId } from "../../../../../domain/wallet/network.ts";
import { config } from "../../../../../shared/config/widget-defaults.ts";
import type {
  ExternalProviderSnapshot,
  RawExternalProviderSnapshot,
} from "../../../../config/external-provider-snapshot.ts";
import {
  externalProviderConnectorId,
  isHostExternalProvider,
} from "../../../external-provider-connector-id.ts";
import {
  type CurrentRef,
  ExternalProvider,
} from "../../../external-provider.ts";
import type {
  ConnectorWithFilteredChains,
  ConnectorWithHostChain,
} from "../../../wallet-connectors.ts";
import type { WalletList } from "../../../wallet-descriptors.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import {
  fromWagmiChainId,
  parseWalletRoutingId,
  toWagmiAccounts,
  toWagmiChainId,
} from "../../wagmi-seam.ts";
import { makeCurrentValueStream } from "../current-value-stream.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { asWidgetConnector, type WidgetConnector } from "../wallet-signer.ts";
import { makeExternalProviderSigner } from "./signer.ts";

const configMeta = {
  id: externalProviderConnectorId,
  name: "External Provider",
  type: "externalProvider",
} as const;

/** The account the host reports, with the public keys it reports for it. */
export type HostAccount = Readonly<{
  address: string;
  publicKeys: RawExternalProviderSnapshot["publicKeys"];
}>;

const hostAccountOf = (host: ExternalProviderSnapshot): HostAccount => ({
  address: host.currentAddress,
  publicKeys: host.type === "raw" ? host.publicKeys : undefined,
});

type ExtraProps = ConnectorWithFilteredChains &
  ConnectorWithHostChain &
  WidgetConnector & {
    /**
     * The host's account with its public keys, which can change without it.
     * Wagmi's connection may still be on the account before.
     */
    $hostAccount: Stream.Stream<HostAccount>;
    /** The host reports another account on another chain, as one change. */
    onAccountMoved: (account: {
      address: string;
      chainId: WalletRoutingId;
    }) => void;
    /** The host's External Provider was replaced, maybe with another account or chain. */
    onHostReported: () => void;
    onSupportedChainsChanged: (args: {
      supportedChainIds: ReadonlyArray<WalletRoutingId> | undefined;
      currentChainId: WalletRoutingId;
    }) => void;
  };

type ExternalConnector = Connector & ExtraProps;

export const isExternalProviderConnector = (
  connector: Connector
): connector is ExternalConnector => isHostExternalProvider(connector);

/**
 * The configured chains a host wallet can be handed transactions for and the
 * host's supported chain IDs keep, in configured order. A Raw External
 * Provider takes any chain's. Every such chain is kept when the host names
 * none; host chain IDs that are not configured, such as networks not enabled
 * for the API key, are dropped.
 */
const selectExternalProviderChains = (
  configured: ReadonlyArray<Chain>,
  type: ExternalProviderSnapshot["type"],
  supportedChainIds: ReadonlyArray<WalletRoutingId> | undefined
): Chain[] => {
  const supported =
    supportedChainIds && new Set<WalletRoutingId>(supportedChainIds);
  return configured.filter(
    ({ id }) =>
      (type === "raw" || isHostWalletChainId(id)) &&
      (supported?.has(id) ?? true)
  );
};

/**
 * Whether the host's External Provider supports a chain enabled for the
 * Widget. The host's current chain does not count: on any other one, the
 * wallet reports it as unsupported and can switch away.
 */
export const areExternalProviderChainsEnabled = (
  configured: ReadonlyArray<Chain>,
  {
    supportedChainIds,
    type,
  }: Pick<ExternalProviderSnapshot, "supportedChainIds" | "type">
): boolean =>
  selectExternalProviderChains(configured, type, supportedChainIds).length > 0;

/**
 * Host chain IDs, current or supported, that are not configured, such as
 * networks not enabled for the API key.
 */
export const ignoredExternalProviderChainIds = (
  configured: ReadonlyArray<Chain>,
  {
    currentChain,
    supportedChainIds = [],
  }: Pick<ExternalProviderSnapshot, "currentChain" | "supportedChainIds">
): WalletRoutingId[] => {
  const hostChainIds = new Set<WalletRoutingId>(supportedChainIds);
  if (currentChain !== undefined) hostChainIds.add(currentChain);
  return [...hostChainIds].filter(
    (chainId) => !configured.some((chain) => chain.id === chainId)
  );
};

export const externalProviderConnector = (
  variant: CurrentRef<ExternalProviderSnapshot>,
  runWalletEffect: RunWalletEffect
): WalletList[number] => ({
  groupName: "External Providers",
  wallets: [
    () => ({
      id: configMeta.id,
      name: configMeta.name,
      iconUrl: config.appIcon,
      iconBackground: "#fff",
      // The host supplies the provider; nothing is injected into the page.
      availability: { _tag: "Remote" },
      chainGroup: {
        id: configMeta.id,
        title: configMeta.name,
        iconUrl: config.appIcon,
      },
      createConnector: () =>
        createConnector<unknown, ExtraProps>((connectorConfig) => {
          const filteredChains = makeCurrentValueStream(
            selectExternalProviderChains(
              connectorConfig.chains,
              variant.current.type,
              variant.current.supportedChainIds
            )
          );
          const hostAccount = makeCurrentValueStream(
            hostAccountOf(variant.current)
          );

          const provider = new ExternalProvider(variant);

          // The account and chain the host reports, and the chain the widget
          // switched that account to since. Another report ends the switches
          // asked for before it.
          let account = addressIdentity(variant.current.currentAddress);
          let reported: WalletRoutingId | undefined =
            variant.current.currentChain;
          let untilReport = new AbortController();
          let switchedTo: WalletRoutingId | undefined;

          const onHostReported: ExtraProps["onHostReported"] = () => {
            const nextHostAccount = hostAccountOf(variant.current);
            if (!Equal.equals(nextHostAccount, hostAccount.get())) {
              hostAccount.set(nextHostAccount);
            }
            const { currentAddress, currentChain } = variant.current;
            const nextAccount = addressIdentity(currentAddress);
            if (currentChain === reported && nextAccount === account) return;
            account = nextAccount;
            reported = currentChain;
            switchedTo = undefined;
            untilReport.abort();
            untilReport = new AbortController();
          };

          const hostChainFor: ExtraProps["hostChainFor"] = (chain) =>
            chain === reported ? (switchedTo ?? chain) : chain;

          const isRawExternalProvider: ExtraProps["isRawExternalProvider"] =
            () => variant.current.type === "raw";

          const hostChain = () => hostChainFor(variant.current.currentChain);

          // With no supported chain left, connect on a configured chain; the
          // wallet state reports it as unsupported until the host recovers.
          const getFallbackChain = () =>
            EArray.head(filteredChains.get()).pipe(
              Option.getOrElse(() => connectorConfig.chains[0])
            );

          const getAccounts: ReturnType<CreateConnectorFn>["getAccounts"] =
            async () =>
              toWagmiAccounts(
                variant.current.currentAddress
                  ? [variant.current.currentAddress]
                  : []
              );

          // Preserve the host's identity even when the topology cannot route it.
          const getChainId: ReturnType<CreateConnectorFn>["getChainId"] =
            async () => toWagmiChainId(hostChain() ?? getFallbackChain().id);

          const connect: ReturnType<CreateConnectorFn>["connect"] = async (
            args
          ) => {
            connectorConfig.emitter.emit("message", { type: "connecting" });

            const [accounts, chainId] = await Promise.all([
              getAccounts(),
              getChainId(),
            ]);
            if (accounts.length === 0) {
              throw new Error("External provider has no connected account");
            }

            return wagmiConnectResult(
              args?.withCapabilities,
              accounts,
              chainId
            );
          };

          const switchChain: ReturnType<CreateConnectorFn>["switchChain"] =
            async ({ chainId }) => {
              const chain = connectorConfig.chains.find(
                (candidate) => candidate.id === chainId
              );

              if (!chain) throw new Error("Chain not found");

              onHostReported();
              if (isRawExternalProvider()) {
                await runWalletEffect(
                  provider.switchChain({ chainId: fromWagmiChainId(chainId) })
                );
                onHostReported();
                // The switch may bring another account, which only the host's
                // next report names: until then the wallet is where it was. A
                // host that reports no network resolves once it published it.
                const { currentAddress } = variant.current;
                if (reported === undefined && currentAddress) {
                  onAccountMoved({
                    address: currentAddress,
                    chainId: fromWagmiChainId(chainId),
                  });
                }
                return chain;
              }
              const { signal } = untilReport;
              const adopt = Effect.sync(() => {
                // A host that reports no chain leaves the connection's in place.
                if (reported !== undefined) switchedTo = chainId;
                onChainChanged(chain.id.toString());
              });
              try {
                await runWalletEffect(
                  provider
                    .switchChain({ chainId: fromWagmiChainId(chainId) })
                    .pipe(Effect.andThen(adopt)),
                  { signal }
                );
              } catch (error) {
                // What the host reported meanwhile counts, not the switch.
                if (!signal.aborted) throw error;
              }
              return chain;
            };

          const disconnect: ReturnType<CreateConnectorFn>["disconnect"] =
            async () => {};

          const getProvider: ReturnType<CreateConnectorFn>["getProvider"] =
            async () => ({});

          const isAuthorized: ReturnType<CreateConnectorFn>["isAuthorized"] =
            async () => Boolean(variant.current.currentAddress);

          const onDisconnect: ReturnType<CreateConnectorFn>["onDisconnect"] =
            () => {
              connectorConfig.emitter.emit("disconnect");
            };

          const onChainChanged: ReturnType<CreateConnectorFn>["onChainChanged"] =
            (chainId) => {
              connectorConfig.emitter.emit("change", {
                chainId: toWagmiChainId(parseWalletRoutingId(chainId)),
              });
            };

          const onAccountsChanged: ReturnType<CreateConnectorFn>["onAccountsChanged"] =
            (accounts) => {
              const connectedAccounts = toWagmiAccounts(
                accounts.filter((account) => !!account)
              );
              if (connectedAccounts.length === 0) {
                onDisconnect();
                return;
              }
              connectorConfig.emitter.emit("change", {
                accounts: connectedAccounts,
              });
            };

          const onAccountMoved: ExtraProps["onAccountMoved"] = ({
            address,
            chainId,
          }) => {
            connectorConfig.emitter.emit("change", {
              accounts: toWagmiAccounts([address]),
              chainId: toWagmiChainId(chainId),
            });
          };

          const onSupportedChainsChanged: ExtraProps["onSupportedChainsChanged"] =
            ({ currentChainId, supportedChainIds }) => {
              filteredChains.set(
                selectExternalProviderChains(
                  connectorConfig.chains,
                  variant.current.type,
                  supportedChainIds
                )
              );

              const chains = filteredChains.get();
              if (
                variant.current.currentChain === undefined &&
                chains.length > 0 &&
                chains.every((c) => c.id !== currentChainId)
              ) {
                onChainChanged(getFallbackChain().id.toString());
              }
            };

          return {
            id: configMeta.id,
            name: configMeta.name,
            type: configMeta.type,
            getAccounts,
            getChainId,
            connect,
            disconnect,
            getProvider,
            isAuthorized,
            onDisconnect,
            onChainChanged,
            onAccountsChanged,
            switchChain,
            ...asWidgetConnector({
              signer: makeExternalProviderSigner(provider, () => ({
                ...variant.current,
                currentChain: hostChain(),
              })),
              // External Provider synchronization follows the host.
              releaseListeners: () => {},
            }),
            $filteredChains: filteredChains.changes,
            $hostAccount: hostAccount.changes,
            isRawExternalProvider,
            hostChainFor,
            onAccountMoved,
            onHostReported,
            onSupportedChainsChanged,
          };
        }),
    }),
  ],
});
