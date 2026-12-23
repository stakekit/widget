import { Effect, Schema, Stream } from "effect";
import { Base64 } from "effect/encoding";
import type { Chain } from "viem";

import {
  addressIdentity,
  WalletAddress,
  type WalletAddress as WalletAddressType,
} from "../../../../domain/identity/identifiers.ts";
import { AdditionalAddresses } from "../../../../domain/wallet/address.ts";
import {
  isCosmosWalletNetwork,
  type WalletNetwork,
} from "../../../../domain/wallet/network.ts";
import { sameWalletScopeOwner } from "../../../../domain/wallet/wallet-scope.ts";
import { config } from "../../../../shared/config/widget-defaults.ts";
import type { WidgetPersistence } from "../../../persistence/widget-persistence.ts";
import { connectorChainsStream } from "../../wallet-connectors.ts";
import {
  disconnectedLedgerConnectorState,
  disconnectedNormalizedWalletState,
  type LedgerConnectorState,
  type NormalizedWalletState,
  type WalletCoreState,
  type WalletState,
} from "../../wallet-state.ts";
import type { MiscChainsMap } from "../adapters/configured-chains.ts";
import type { CosmosChainsMap } from "../adapters/cosmos/chains.ts";
import {
  type CosmosChainWallet,
  isCosmosConnector,
} from "../adapters/cosmos/cosmos-connector-meta.ts";
import type { EvmChainsMap } from "../adapters/evm/chains.ts";
import {
  type HostAccount,
  isExternalProviderConnector,
} from "../adapters/external-provider/index.ts";
import { isLedgerLiveConnector } from "../adapters/ledger/ledger-live-connector-meta.ts";
import type { SubstrateChainsMap } from "../adapters/substrate/chains.ts";
import { answerLimit } from "../platform/wagmi-operations.ts";
import type { WalletRoutingContext } from "./router.ts";
import type { WalletController } from "./wagmi-config.ts";

export type WalletStateController = {
  readonly cosmosConfig: { readonly cosmosChainsMap: Partial<CosmosChainsMap> };
  readonly evmConfig: {
    readonly evmChainsMap: Partial<EvmChainsMap>;
  };
  readonly isLedgerLive: boolean;
  readonly miscConfig: { readonly miscChainsMap: Partial<MiscChainsMap> };
  readonly substrateConfig: {
    readonly substrateChainsMap: Partial<SubstrateChainsMap>;
  };
};

const wagmiNetworkToSKNetwork = (
  chain: Chain,
  controller: WalletStateController
): WalletNetwork | null =>
  Object.values({
    ...controller.evmConfig.evmChainsMap,
    ...controller.cosmosConfig.cosmosChainsMap,
    ...controller.miscConfig.miscChainsMap,
    ...controller.substrateConfig.substrateChainsMap,
  }).find((c) => c.wagmiChain.id === chain.id)?.network ?? null;

type WalletProjectionInput = {
  readonly additionalAddresses: AdditionalAddresses | null;
  readonly connection: WalletCoreState["connection"];
  readonly connectorChains: Chain[];
  readonly controller: WalletStateController;
  readonly forceAddress: string | undefined;
  readonly ledgerState: LedgerConnectorState;
  readonly previous?: NormalizedWalletState;
};

const decodeProjectionFacts = ({
  additionalAddresses,
  connection,
  connectorChains,
  controller,
  forceAddress,
  ledgerState,
  previous,
}: WalletProjectionInput) => {
  const isLedgerLive =
    controller.isLedgerLive ||
    !!(connection.connector && isLedgerLiveConnector(connection.connector));
  const common = { connectorChains, isLedgerLive };
  const rawAddress = forceAddress || connection.address || null;
  const address = rawAddress
    ? Schema.decodeSync(WalletAddress)(rawAddress)
    : null;
  const chain = connection.chain ?? null;
  const connector = connection.connector ?? null;
  const isChainExcluded =
    chain !== null &&
    connector !== null &&
    isExternalProviderConnector(connector) &&
    !connectorChains.some((supportedChain) => supportedChain.id === chain.id);
  const network =
    chain && !isChainExcluded
      ? wagmiNetworkToSKNetwork(chain, controller)
      : null;

  return {
    additionalAddresses,
    address,
    chain,
    common,
    connector,
    ledgerState,
    network,
    previous,
  };
};

const connectingWalletState = (
  facts: ReturnType<typeof decodeProjectionFacts>
): NormalizedWalletState => {
  const {
    additionalAddresses,
    address,
    chain,
    common,
    connector,
    ledgerState,
    network,
    previous,
  } = facts;

  if (chain && !network) {
    return {
      ...common,
      additionalAddresses: null,
      address,
      chain,
      connector,
      isLedgerLiveAccountPlaceholder: false,
      ledgerAccounts: null,
      network: null,
      status: "unsupported",
    };
  }

  const connectingConnector = connector ?? previous?.connector ?? null;
  if (address && chain && connectingConnector && network) {
    const samePreviousOwner =
      previous?.address &&
      previous.network &&
      sameWalletScopeOwner(previous, {
        address,
        network,
      });
    const samePreviousConnector =
      samePreviousOwner && previous.connector?.uid === connectingConnector.uid;

    return {
      ...common,
      additionalAddresses: samePreviousOwner
        ? previous.additionalAddresses
        : additionalAddresses,
      address,
      chain,
      connector: connectingConnector,
      isLedgerLiveAccountPlaceholder:
        isLedgerLiveConnector(connectingConnector) &&
        address === connectingConnector.noAccountPlaceholder,
      ledgerAccounts: samePreviousConnector
        ? (previous.ledgerAccounts ?? ledgerState.accounts)
        : ledgerState.accounts,
      network,
      status: "connecting",
    };
  }

  if (
    previous?.address &&
    previous.network &&
    previous.chain &&
    previous.connector &&
    previous.ledgerAccounts
  ) {
    if (
      isExternalProviderConnector(previous.connector) &&
      !common.connectorChains.some(
        (supportedChain) => supportedChain.id === previous.chain.id
      )
    ) {
      return {
        ...previous,
        ...common,
        additionalAddresses: null,
        isLedgerLiveAccountPlaceholder: false,
        ledgerAccounts: null,
        network: null,
        status: "unsupported",
      };
    }

    return {
      ...previous,
      ...common,
      status: "connecting",
    };
  }

  return {
    ...disconnectedNormalizedWalletState,
    ...common,
    status: "connecting",
  };
};

export const normalizeWalletState = (
  input: WalletProjectionInput
): NormalizedWalletState => {
  const { connection } = input;
  const isLedgerLive =
    input.controller.isLedgerLive ||
    !!(connection.connector && isLedgerLiveConnector(connection.connector));
  const common = { connectorChains: input.connectorChains, isLedgerLive };

  if (
    connection.status !== "connected" &&
    connection.status !== "connecting" &&
    connection.status !== "reconnecting"
  ) {
    return { ...disconnectedNormalizedWalletState, ...common };
  }

  const facts = decodeProjectionFacts(input);

  if (
    connection.status === "connecting" ||
    connection.status === "reconnecting"
  ) {
    return connectingWalletState(facts);
  }

  const {
    additionalAddresses,
    address,
    chain,
    connector,
    ledgerState,
    network,
  } = facts;

  if (!network) {
    return {
      ...common,
      additionalAddresses: null,
      address,
      chain,
      connector,
      isLedgerLiveAccountPlaceholder: false,
      ledgerAccounts: null,
      network: null,
      status: "unsupported",
    };
  }

  if (!address || !chain || !connector) {
    return {
      ...disconnectedNormalizedWalletState,
      ...common,
      status: "connecting",
    };
  }

  return {
    ...common,
    additionalAddresses,
    address,
    chain,
    connector,
    isLedgerLiveAccountPlaceholder:
      isLedgerLiveConnector(connector) &&
      address === connector.noAccountPlaceholder,
    ledgerAccounts: ledgerState.accounts,
    network,
    status: "connected",
  };
};

export const transitionalWalletState = (
  input: WalletProjectionInput
): NormalizedWalletState => {
  if (input.connection.status === "disconnected") {
    return normalizeWalletState(input);
  }

  const previous = input.previous;
  const connectorChains =
    previous?.connector &&
    isExternalProviderConnector(previous.connector) &&
    (!input.connection.connector ||
      previous.connector.uid === input.connection.connector.uid)
      ? previous.connectorChains
      : input.connectorChains;

  return connectingWalletState(
    decodeProjectionFacts({ ...input, connectorChains })
  );
};

const makeLedgerConnectorStateStream = (
  connector: WalletCoreState["connection"]["connector"]
) => {
  if (!connector || !isLedgerLiveConnector(connector)) {
    return Stream.succeed(disconnectedLedgerConnectorState);
  }

  return Stream.zipLatestAll(
    connector.$accountsOnCurrentChain,
    connector.$currentAccountId,
    connector.$disabledChains
  ).pipe(
    Stream.map(
      ([accounts, currentAccountId, disabledChains]) =>
        ({
          accounts,
          currentAccountId,
          disabledChains,
        }) satisfies LedgerConnectorState
    ),
    Stream.changes
  );
};

const logDegradedSlice = (slice: string, cause: unknown) =>
  Effect.logWarning("Wallet state enrichment degraded").pipe(
    Effect.annotateLogs({ cause, slice })
  );

const makeCosmosChainWalletStream = (
  connector: WalletCoreState["connection"]["connector"]
) => {
  if (!connector || !isCosmosConnector(connector)) {
    return Stream.succeed<CosmosChainWallet | null>(null);
  }

  return connector.$chainWallet.pipe(Stream.changes);
};

type AdditionalAddressesRead = {
  readonly addresses: Effect.Effect<AdditionalAddresses | null>;
  /** Whether `addresses` waits for the wallet, `answerLimit` at most. */
  readonly asksWallet: boolean;
};

const noAdditionalAddresses: AdditionalAddressesRead = {
  addresses: Effect.succeed(null),
  asksWallet: false,
};

const readCosmosAdditionalAddresses = Effect.fn(
  "readCosmosAdditionalAddresses"
)(function* ({
  address,
  chainWallet,
  readStoredPublicKeys,
}: {
  readonly address: WalletAddressType;
  readonly chainWallet: CosmosChainWallet;
  readonly readStoredPublicKeys: WidgetPersistence["Service"]["readStoredPublicKeys"];
}) {
  const storedPublicKeys = yield* readStoredPublicKeys;
  const storedPublicKey = storedPublicKeys[address];
  const cosmosPubKey = storedPublicKey
    ? Effect.succeed(storedPublicKey)
    : chainWallet.getAccount.pipe(
        Effect.timeout(answerLimit),
        Effect.map((account) => Base64.encode(account.pubkey))
      );

  return {
    addresses: cosmosPubKey.pipe(
      Effect.flatMap((key) =>
        Schema.decodeEffect(AdditionalAddresses)({ cosmosPubKey: key })
      ),
      Effect.catchCause((cause) =>
        logDegradedSlice("cosmos-additional-addresses", cause).pipe(
          Effect.as(null)
        )
      )
    ),
    asksWallet: !storedPublicKey,
  } satisfies AdditionalAddressesRead;
});

const readAdditionalAddresses = Effect.fn("readAdditionalAddresses")(
  function* ({
    chainWallet,
    connection,
    readStoredPublicKeys,
  }: {
    readonly chainWallet: CosmosChainWallet | null;
    readonly connection: WalletCoreState["connection"];
    readonly readStoredPublicKeys: WidgetPersistence["Service"]["readStoredPublicKeys"];
  }) {
    const connector = connection.connector;
    if (
      !connection.isConnected ||
      !connection.address ||
      !chainWallet ||
      !connector ||
      !isCosmosConnector(connector)
    ) {
      return noAdditionalAddresses;
    }

    return yield* Schema.decodeEffect(WalletAddress)(connection.address).pipe(
      Effect.flatMap((address) =>
        readCosmosAdditionalAddresses({
          address,
          chainWallet,
          readStoredPublicKeys,
        })
      ),
      Effect.catchCause((cause) =>
        logDegradedSlice("cosmos-additional-addresses", cause).pipe(
          Effect.as(noAdditionalAddresses)
        )
      )
    );
  }
);

const makeHostAccountStream = (
  connector: WalletCoreState["connection"]["connector"]
) =>
  connector && isExternalProviderConnector(connector)
    ? connector.$hostAccount
    : Stream.succeed<HostAccount | null>(null);

/**
 * The public key a Raw External Provider reports for the connected account on
 * the connected network. Its keys belong to the account it reports, which
 * wagmi's connection follows a moment later: another account's are never used.
 */
const hostAdditionalAddresses = (
  host: HostAccount | null,
  { address, chain }: WalletCoreState["connection"],
  controller: WalletStateController
): AdditionalAddresses | null => {
  if (
    !host?.publicKeys ||
    !address ||
    !chain ||
    addressIdentity(address) !== addressIdentity(host.address)
  ) {
    return null;
  }
  const network = wagmiNetworkToSKNetwork(chain, controller);
  if (network === null) return null;
  const { cosmosPubKey, tezosPubKey } = host.publicKeys;
  if (cosmosPubKey && isCosmosWalletNetwork(network)) return { cosmosPubKey };
  return tezosPubKey && network === "tezos" ? { tezosPubKey } : null;
};

type CompleteWalletState = {
  readonly routing: WalletRoutingContext;
  readonly state: WalletState;
};

const recoverWalletStateSlice = <A>(slice: string, fallback: A) =>
  Stream.catchCause((cause) =>
    Stream.fromEffect(logDegradedSlice(slice, cause).pipe(Effect.as(fallback)))
  );

/**
 * The wallet's complete states. Without a `previous` one this is the start,
 * which a wallet that has to be asked for its public key does not hold up: it
 * gets a connecting state, and the states after it ask the wallet.
 */
export const makeCompleteWalletStateStream = ({
  controller,
  previous,
  projection,
  readStoredPublicKeys,
}: {
  readonly controller: WalletController;
  readonly previous?: NormalizedWalletState;
  readonly projection: WalletCoreState;
  readonly readStoredPublicKeys: WidgetPersistence["Service"]["readStoredPublicKeys"];
}): Stream.Stream<CompleteWalletState> => {
  const connector = projection.connection.connector;
  // Connectors hold their family's chains; wagmi's carry the host's icons.
  const configuredChains = new Map<Chain["id"], Chain>(
    controller.wagmiConfig.chains.map((chain) => [chain.id, chain])
  );
  const asConfigured = (chains: ReadonlyArray<Chain>): Chain[] =>
    chains.map((chain) => configuredChains.get(chain.id) ?? chain);
  const { evmChains } = controller.evmConfig;
  const connectorChains = connectorChainsStream(connector, evmChains).pipe(
    Stream.changes,
    recoverWalletStateSlice<ReadonlyArray<Chain>>(
      "connector-chains",
      evmChains
    ),
    Stream.map(asConfigured)
  );
  const ledgerState = makeLedgerConnectorStateStream(connector).pipe(
    recoverWalletStateSlice("ledger-state", disconnectedLedgerConnectorState),
    Stream.map((ledger): LedgerConnectorState => ({
      ...ledger,
      disabledChains: asConfigured(ledger.disabledChains),
    }))
  );
  const cosmosChainWallet = makeCosmosChainWalletStream(connector).pipe(
    recoverWalletStateSlice("cosmos-chain-wallet", null)
  );
  return Stream.zipLatestAll(
    connectorChains,
    ledgerState,
    cosmosChainWallet,
    makeHostAccountStream(connector)
  ).pipe(
    Stream.switchMap(([chains, ledger, chainWallet, hostAccount]) => {
      const input = {
        connection: projection.connection,
        connectorChains: chains,
        controller,
        forceAddress: config.env.forceAddress,
        ledgerState: ledger,
        ...(previous === undefined ? {} : { previous }),
      };
      const complete = (state: NormalizedWalletState): CompleteWalletState => ({
        routing: { actions: controller.actions, state },
        state: { connection: state, ledger },
      });
      return Stream.unwrap(
        readAdditionalAddresses({
          chainWallet,
          connection: projection.connection,
          readStoredPublicKeys,
        }).pipe(
          Effect.map(({ addresses, asksWallet }) => {
            if (asksWallet && previous === undefined) {
              return Stream.succeed(
                complete(
                  transitionalWalletState({
                    ...input,
                    additionalAddresses: null,
                  })
                )
              );
            }
            return Stream.fromEffect(
              addresses.pipe(
                Effect.map((additionalAddresses) =>
                  complete(
                    normalizeWalletState({
                      ...input,
                      additionalAddresses:
                        additionalAddresses ??
                        hostAdditionalAddresses(
                          hostAccount,
                          projection.connection,
                          controller
                        ),
                    })
                  )
                )
              )
            );
          })
        )
      );
    }),
    Stream.changes
  );
};
