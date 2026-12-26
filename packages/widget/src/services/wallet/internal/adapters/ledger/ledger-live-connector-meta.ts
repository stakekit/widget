import type { Account } from "@ledgerhq/wallet-api-client";
import type { Connector } from "@wagmi/core";
import type { Effect, Stream } from "effect";
import type { Address } from "viem";

import type { ConnectorWithFilteredChains } from "../../../wallet-connectors.ts";
import type { Chain } from "../../../wallet-descriptors.ts";
import type { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { WidgetConnector } from "../wallet-signer.ts";

export const configMeta = {
  id: "ledgerLive",
  name: "Ledger Live",
  type: "ledgerLive",
};

export type ExtraProps = ConnectorWithFilteredChains &
  WidgetConnector & {
    $disabledChains: Stream.Stream<Chain[]>;
    $currentAccountId: Stream.Stream<string | undefined>;
    $accountsOnCurrentChain: Stream.Stream<Account[]>;
    requestAndSwitchAccount: (
      chain: Chain
    ) => Effect.Effect<Chain, WalletIntegrationError>;
    switchAccount: (account: Account) => void;
    noAccountPlaceholder: Address;
  };

type LedgerLiveConnector = Connector & ExtraProps;

export const isLedgerLiveConnector = (
  connector: Connector
): connector is LedgerLiveConnector => connector.id === configMeta.id;
