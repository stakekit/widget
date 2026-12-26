import type { Account, Currency } from "@ledgerhq/wallet-api-client";
import {
  WalletAPIClient,
  WindowMessageTransport,
} from "@ledgerhq/wallet-api-client";
import type { CreateConnectorFn } from "@wagmi/core";
import { createConnector } from "@wagmi/core";
import { Effect, Stream } from "effect";

import { addressIdentity } from "../../../../../domain/identity/identifiers.ts";
import type { InitParams } from "../../../../config/init-params.ts";
import type {
  Chain,
  WalletDetailsParams,
  WalletList,
} from "../../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import { walletImages } from "../../runtime/assets.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { parseWalletRoutingId, toWagmiAccount } from "../../wagmi-seam.ts";
import { makeCurrentValueStream } from "../current-value-stream.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { makeWagmiConnectorEvents } from "../wagmi-connector-events.ts";
import { asWidgetConnector } from "../wallet-signer.ts";
import {
  ledgerChainPriority,
  type SupportedLedgerLiveFamilies,
} from "./chains.ts";
import { configMeta, type ExtraProps } from "./ledger-live-connector-meta.ts";
import {
  makePrepareLedgerLiveTransaction,
  type PrepareLedgerLiveTransaction,
} from "./prepare-ledger-live-transaction.ts";
import { asLedgerRejection, makeLedgerSigner } from "./signer.ts";
import {
  type EnabledChainsMap,
  getFilteredSupportedLedgerFamiliesWithCurrency,
  getLedgerCurrencies,
  isSupportedLedgerLiveFamily,
  type LedgerChainItem,
} from "./utils.ts";

const createLedgerLiveConnector = ({
  walletDetailsParams,
  enabledChainsMap,
  isLedgerDappBrowser,
  prepareTransaction,
  queryParams,
  runWalletEffect,
}: {
  enabledChainsMap: EnabledChainsMap;
  isLedgerDappBrowser: boolean;
  prepareTransaction: PrepareLedgerLiveTransaction;
  queryParams: InitParams;
  runWalletEffect: RunWalletEffect;
  walletDetailsParams: WalletDetailsParams;
}) =>
  createConnector<unknown, ExtraProps>((config) => {
    const noAccountPlaceholder = toWagmiAccount("N/A");
    const filteredChains = makeCurrentValueStream<Chain[]>([]);
    const disabledChains = makeCurrentValueStream<Chain[]>([]);
    const currentAccount = makeCurrentValueStream<Account | undefined>(
      undefined
    );

    const currentAccountId = currentAccount.changes.pipe(
      Stream.map((value) => value?.parentAccountId ?? value?.id)
    );
    let ledgerAccounts: Account[] = [];
    const accountsOnCurrentChainState = makeCurrentValueStream<Account[]>([]);
    let currentChain: LedgerChainItem | null = null;
    let filteredSkSupportedChainsToCurrencyIdMap: Map<
      Chain["id"],
      Currency["id"]
    > | null = null;
    let filteredSkSupportedChainsValues: Map<
      SupportedLedgerLiveFamilies,
      Map<string, LedgerChainItem>
    > | null = null;

    const transport = new WindowMessageTransport();
    transport.connect();
    const walletApiClient = new WalletAPIClient(transport);

    const connect: ReturnType<CreateConnectorFn>["connect"] = async (args) => {
      config.emitter.emit("message", { type: "connecting" });

      /**
       * Create Map<CryptoCurrency['id'], CryptoCurrency['family']>
       * then use TokenCurrency parent to get CryptoCurrency family
       * and add to map TokenCurrency['id'] => CryptoCurrency['family']
       */
      const ledgerCurrencies = await runWalletEffect(
        getLedgerCurrencies(walletApiClient)
      );

      const allAccounts = await runWalletEffect(
        Effect.tryPromise({
          try: () => walletApiClient.account.list(),
          catch: (cause) =>
            new WalletIntegrationError({
              cause,
              message: "could not get accounts",
              operation: "ledger-list-accounts",
            }),
        }).pipe(
          Effect.map((val) => ({
            accounts: val,
            accountsMap: new Map<Account["id"], Account>(
              val.map((v) => [v.id, v])
            ),
          })),
          Effect.map((val) =>
            val.accounts.map((acc) =>
              acc.parentAccountId
                ? (() => {
                    const parentAccount = val.accountsMap.get(
                      acc.parentAccountId
                    );

                    return parentAccount
                      ? { ...acc, currency: parentAccount.currency }
                      : acc;
                  })()
                : acc
            )
          )
        )
      );

      ledgerAccounts = allAccounts.filter((a) => !a.parentAccountId);

      const filteredSupportedLedgerFamiliesWithCurrency =
        getFilteredSupportedLedgerFamiliesWithCurrency({
          ledgerCurrencies,
          accounts: ledgerAccounts,
          enabledChainsMap,
        });

      filteredSkSupportedChainsToCurrencyIdMap = new Map(
        [...filteredSupportedLedgerFamiliesWithCurrency.values()].flatMap((v) =>
          [...v.values()].map((v) => [v.chain.id, v.currencyId])
        )
      );

      filteredSkSupportedChainsValues =
        filteredSupportedLedgerFamiliesWithCurrency;

      const enabled: Chain[] = [];
      const disabled: Chain[] = [];
      for (const items of filteredSupportedLedgerFamiliesWithCurrency.values()) {
        for (const item of items.values()) {
          if (item.enabled) {
            enabled.push(item.chain);
          } else {
            disabled.push(item.chain);
          }
        }
      }

      // Set chains to expose for switcher
      filteredChains.set([...enabled, ...disabled]);
      disabledChains.set(disabled);

      const accountsWithChain = allAccounts
        .flatMap((account) => {
          const family = ledgerCurrencies.get(account.currency);

          if (!family || !isSupportedLedgerLiveFamily(family)) return [];

          const itemMap =
            filteredSupportedLedgerFamiliesWithCurrency.get(family);
          const chainItem = itemMap?.get("*") || itemMap?.get(account.currency);

          return chainItem ? [{ account, chainItem }] : [];
        })
        .sort((a, b) => {
          const aPriority = ledgerChainPriority.get(a.chainItem.network) || 999;
          const bPriority = ledgerChainPriority.get(b.chainItem.network) || 999;

          return aPriority - bPriority;
        });

      if (!accountsWithChain.length) {
        const defaultChain = filteredSupportedLedgerFamiliesWithCurrency
          .get("ethereum")
          ?.get("ethereum");

        if (!defaultChain) throw new Error("Default chain not found");

        accountsOnCurrentChainState.set([]);
        currentChain = defaultChain;

        onAccountsChanged([noAccountPlaceholder]);
        onChainChanged(defaultChain.chain.id.toString());

        return wagmiConnectResult(
          args?.withCapabilities,
          [noAccountPlaceholder],
          defaultChain.chain.id
        );
      }

      const getLinkedAccount = () => {
        const { accountId } = queryParams;
        if (!accountId) return undefined;
        if (!accountId.startsWith("js:")) {
          return accountsWithChain.find(
            ({ account }) => account.id === accountId
          );
        }
        // Ledger Live's own ids: `js:2:<currency>:<address>:<derivation>`.
        const [, , currency, address = ""] = accountId.split(":");
        const linked = addressIdentity(address);
        const sameAddress = accountsWithChain.filter(
          ({ account }) => addressIdentity(account.address) === linked
        );
        return (
          sameAddress.find(({ account }) => account.currency === currency) ??
          sameAddress[0]
        );
      };
      const accountWithChain =
        getLinkedAccount() ??
        (queryParams.network
          ? accountsWithChain.find(
              (value) => value.chainItem.network === queryParams.network
            )
          : undefined) ??
        accountsWithChain[0];

      if (!accountWithChain) throw new Error("Account not found");

      currentAccount.set(accountWithChain.account);
      const { currencyId } = accountWithChain.chainItem;
      currentChain = accountWithChain.chainItem;
      accountsOnCurrentChainState.set(
        ledgerAccounts.filter(({ currency }) => currency === currencyId)
      );

      onAccountsChanged([accountWithChain.account.address]);
      onChainChanged(currentChain.chain.id.toString());

      return wagmiConnectResult(
        args?.withCapabilities,
        [accountWithChain.account.address],
        currentChain.chain.id
      );
    };

    const { onAccountsChanged, onChainChanged, onDisconnect } =
      makeWagmiConnectorEvents(config.emitter, parseWalletRoutingId);

    const getProvider: ReturnType<CreateConnectorFn>["getProvider"] =
      async () => ({});

    const isAuthorized: ReturnType<CreateConnectorFn>["isAuthorized"] =
      async () => isLedgerDappBrowser;

    const disconnect: ReturnType<CreateConnectorFn>["disconnect"] = async () =>
      transport.disconnect();

    const getChainId: ReturnType<CreateConnectorFn>["getChainId"] =
      async () => {
        const id = currentChain?.chain.id;

        if (!id) throw new Error("Chain not found");

        return id;
      };

    const getAccounts: ReturnType<CreateConnectorFn>["getAccounts"] =
      async () => [
        toWagmiAccount(currentAccount.get()?.address ?? noAccountPlaceholder),
      ];

    const switchAccount = (account: Account) => {
      currentAccount.set(account);
      onAccountsChanged([account.address]);
    };

    const requestAndSwitchAccount = (chain: Chain) =>
      Effect.gen(function* () {
        const currencyId = filteredSkSupportedChainsToCurrencyIdMap?.get(
          chain.id
        );

        if (!currencyId) {
          return yield* new WalletIntegrationError({
            message: "Chain not found",
            operation: "ledger-request-account",
          });
        }

        const account = yield* Effect.tryPromise({
          try: () =>
            walletApiClient.account.request({ currencyIds: [currencyId] }),
          catch: (cause) =>
            new WalletIntegrationError({
              cause: asLedgerRejection(cause),
              message: "could not request account",
              operation: "ledger-request-account",
            }),
        });

        ledgerAccounts.push(account);
        // The connector already lists networks without an account.
        disabledChains.set(
          disabledChains.get().filter((c) => c.id !== chain.id)
        );
        return yield* Effect.tryPromise({
          try: () => switchChain({ chainId: chain.id }),
          catch: (cause) =>
            new WalletIntegrationError({
              cause,
              message: "failed to switch to new chain",
              operation: "ledger-switch-chain",
            }),
        });
      });

    const switchChain: NonNullable<
      ReturnType<CreateConnectorFn>["switchChain"]
    > = async ({ chainId }): Promise<Chain> => {
      const currChain = currentChain;

      if (!currChain || !filteredSkSupportedChainsValues)
        throw new Error("Chain not found");

      const skSupportedChain = [...filteredSkSupportedChainsValues.values()]
        .flatMap((v) => [...v.values()])
        .find((v) => v.chain.id === chainId);

      if (!skSupportedChain) throw new Error("Chain not found");

      const selected = currentAccount.get();
      const accounts = ledgerAccounts.filter(
        ({ currency }) => currency === skSupportedChain.currencyId
      );
      const selectedAddress = selected && addressIdentity(selected.address);
      const account =
        selected && currChain.chain.id === skSupportedChain.chain.id
          ? selected
          : (accounts.find(
              ({ address }) => addressIdentity(address) === selectedAddress
            ) ?? accounts[0]);
      // Refused before any change: the selected account and network stay in use.
      if (!account) throw new Error("Account not found");

      currentChain = skSupportedChain;
      accountsOnCurrentChainState.set(accounts);
      currentAccount.set(account);

      onChainChanged(chainId.toString());
      onAccountsChanged([account.address]);

      return skSupportedChain.chain;
    };

    return {
      ...walletDetailsParams,
      id: configMeta.id,
      name: configMeta.name,
      type: configMeta.type,
      connect,
      onAccountsChanged,
      onChainChanged,
      onDisconnect,
      getProvider,
      isAuthorized,
      getChainId,
      disconnect,
      switchChain,
      getAccounts,
      switchAccount,
      requestAndSwitchAccount,
      ...asWidgetConnector({
        signer: makeLedgerSigner({
          prepareTransaction,
          selection: () => {
            const account = currentAccount.get();
            return account && currentChain
              ? { account, network: currentChain.network }
              : undefined;
          },
          walletApiClient,
        }),
        // Ledger Live ends with the page; this stops only our messages.
        releaseListeners: () => transport.disconnect(),
      }),
      $accountsOnCurrentChain: accountsOnCurrentChainState.changes,
      $filteredChains: filteredChains.changes,
      $currentAccountId: currentAccountId,
      $disabledChains: disabledChains.changes,
      noAccountPlaceholder,
    };
  });

export const ledgerLiveConnector = ({
  enabledChainsMap,
  isLedgerDappBrowser,
  queryParams,
  runWalletEffect,
}: {
  enabledChainsMap: EnabledChainsMap;
  isLedgerDappBrowser: boolean;
  queryParams: InitParams;
  runWalletEffect: RunWalletEffect;
}): Effect.Effect<WalletList[number]> =>
  Effect.gen(function* () {
    const prepareTransaction = yield* makePrepareLedgerLiveTransaction;

    return {
      groupName: "Ledger Live",
      wallets: [
        () => ({
          id: configMeta.id,
          name: configMeta.name,
          iconUrl: walletImages.ledgerLogo,
          iconBackground: "#fff",
          chainGroup: {
            id: configMeta.id,
            title: configMeta.name,
            iconUrl: walletImages.ledgerLogo,
          },
          // Ledger Live's dapp browser provides the wallet; it has no
          // extension to install, so the entry is hidden anywhere else.
          availability: {
            _tag: "Injected",
            detect: Effect.succeed(isLedgerDappBrowser),
          },
          createConnector: (walletDetailsParams) =>
            createLedgerLiveConnector({
              walletDetailsParams,
              enabledChainsMap,
              isLedgerDappBrowser,
              prepareTransaction,
              queryParams,
              runWalletEffect,
            }),
        }),
      ],
    };
  });
