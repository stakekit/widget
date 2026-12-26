import type { Connector, CreateConnectorFn } from "@wagmi/core";
import { createConnector } from "@wagmi/core";
import { Array as EArray, Option } from "effect";
import type { Chain } from "viem/chains";

import { config } from "../../../../../shared/config/widget-defaults.ts";
import type { ExternalProviderSnapshot } from "../../../../config/external-provider-snapshot.ts";
import {
  externalProviderConnectorId,
  isHostExternalProvider,
} from "../../../external-provider-connector-id.ts";
import {
  type CurrentRef,
  ExternalProvider,
} from "../../../external-provider.ts";
import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type { WalletList } from "../../../wallet-descriptors.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import {
  parseWalletRoutingId,
  toWagmiAccounts,
  toWagmiChainId,
} from "../../wagmi-seam.ts";
import { makeCurrentValueStream } from "../current-value-stream.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";

const configMeta = {
  id: externalProviderConnectorId,
  name: "External Provider",
  type: "externalProvider",
} as const;

type ExtraProps = ConnectorWithFilteredChains &
  Pick<
    ExternalProvider,
    | "sendBorrowTransaction"
    | "sendTransaction"
    | "canSignZamaPermit"
    | "signMessage"
    | "signTypedData"
    | "signZamaPermit"
  > & {
    onSupportedChainsChanged: (args: {
      supportedChainIds: ReadonlyArray<number> | undefined;
      currentChainId: number;
    }) => void;
  };

type ExternalConnector = Connector & ExtraProps;

export const isExternalProviderConnector = (
  connector: Connector
): connector is ExternalConnector => isHostExternalProvider(connector);

/**
 * The configured chains the host's supported chain IDs keep, in configured
 * order. Every configured chain is kept when the host names none; host chain
 * IDs that are not configured, such as networks not enabled for the API key,
 * are dropped.
 */
const selectExternalProviderChains = (
  configured: ReadonlyArray<Chain>,
  supportedChainIds: ReadonlyArray<number> | undefined
): Chain[] => {
  if (supportedChainIds === undefined) return [...configured];
  const supported = new Set(supportedChainIds);
  return configured.filter((chain) => supported.has(chain.id));
};

/**
 * Whether the host's chains are enabled for the Widget: at least one supported
 * chain remains, and the host's current chain, when set, is configured. A
 * configured current chain the host left out of its own supported list is
 * still enabled; the wallet reports it as unsupported and can switch away.
 */
export const areExternalProviderChainsEnabled = (
  configured: ReadonlyArray<Chain>,
  {
    currentChain,
    supportedChainIds,
  }: Pick<ExternalProviderSnapshot, "currentChain" | "supportedChainIds">
): boolean =>
  selectExternalProviderChains(configured, supportedChainIds).length > 0 &&
  (currentChain === undefined ||
    configured.some((chain) => chain.id === currentChain));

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
): number[] => {
  const hostChainIds = new Set(supportedChainIds);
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
              variant.current.supportedChainIds
            )
          );

          const provider = new ExternalProvider(variant);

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
            async () => variant.current.currentChain ?? getFallbackChain().id;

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

              await runWalletEffect(provider.switchChain({ chainId }));
              onChainChanged(chain.id.toString());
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

          const onSupportedChainsChanged: ExtraProps["onSupportedChainsChanged"] =
            ({ currentChainId, supportedChainIds }) => {
              filteredChains.set(
                selectExternalProviderChains(
                  connectorConfig.chains,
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
            sendBorrowTransaction:
              provider.sendBorrowTransaction.bind(provider),
            sendTransaction: provider.sendTransaction.bind(provider),
            signMessage: provider.signMessage.bind(provider),
            signTypedData: provider.signTypedData.bind(provider),
            canSignZamaPermit: provider.canSignZamaPermit.bind(provider),
            signZamaPermit: provider.signZamaPermit.bind(provider),
            $filteredChains: filteredChains.changes,
            onSupportedChainsChanged,
          };
        }),
    }),
  ],
});
