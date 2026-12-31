import { coinbaseWallet as createCoinbaseConnector } from "@wagmi/connectors";
import type { Connector, CreateConnectorFn } from "@wagmi/core";
import { Duration, Effect, Exit, Option, Schema } from "effect";
import type { Address } from "viem";

import { evmChainGroup } from "../../../../../services/wallet/evm-chain-group.ts";
import { isMobileWalletEnvironment } from "../../../browser-environment.ts";
import type {
  CreateWalletDescriptor,
  CreateWalletOptions,
  WalletDescriptor,
} from "../../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import { walletAppOf } from "../../platform/wallet-connect-deep-link.ts";
import {
  makeWalletConnectConnection,
  type WalletConnectConnection,
  type WalletConnectPresentation,
} from "../../platform/wallet-connect-presentation.ts";
import {
  connectBesideSdkDialogs,
  type SdkDialogOptions,
} from "../sdk-dialogs.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { asWidgetConnector, type WidgetConnector } from "../wallet-signer.ts";
import { connectEvmWallet } from "./decline.ts";
import coinbaseWalletIcon from "./icons/coinbase-wallet.svg";
import injectedWalletIcon from "./icons/injected-wallet.svg";
import ledgerWalletIcon from "./icons/ledger-wallet.svg";
import metaMaskWalletIcon from "./icons/meta-mask.svg";
import walletConnectIcon from "./icons/wallet-connect.svg";
import { failWhenProviderMissing } from "./injected-availability.ts";
import { injectedConnector } from "./injected-connector.ts";
import {
  evmAppSession,
  logoutSettled,
  type ReleasableListeners,
  type WalletConnectConnectorFn,
  type WalletConnectConnectorParameters,
  type WalletConnectEvmProvider,
  walletConnectConnector,
} from "./wallet-connect-connector.ts";

const withWalletDetails = (
  connector: CreateConnectorFn,
  details: Parameters<WalletDescriptor["createConnector"]>[0]
) =>
  ((config) => ({
    ...connector(config),
    walletDetails: details.walletDetails,
  })) satisfies ReturnType<WalletDescriptor["createConnector"]>;

export type EvmWalletPresentationOptions = {
  readonly walletConnectPresentation: WalletConnectPresentation;
  /** The page's WalletConnect provider (`walletConnectPageClients`). */
  readonly walletConnectProvider: WalletConnectConnectorParameters["provider"];
} & SdkDialogOptions;

export type EvmWallets = {
  readonly coinbaseWallet: CreateWalletDescriptor;
  readonly metaMaskWallet: CreateWalletDescriptor;
  readonly ledgerWallet: CreateWalletDescriptor;
  readonly walletConnectWallet: CreateWalletDescriptor;
};

/** How long a connect waits for the last session to end, as a logout does. */
const logoutLimit = Duration.seconds(5);

type WalletConnectRequest = {
  readonly connector: Pick<Connector, "connect"> & {
    readonly getProvider: () => Promise<WalletConnectEvmProvider>;
  };
  readonly emitter: Parameters<CreateConnectorFn>[0]["emitter"];
  readonly parameters: Parameters<Connector["connect"]>[0];
  readonly failure: (cause: unknown) => WalletIntegrationError;
};
type SharedWalletConnectConnection = {
  request: WalletConnectRequest;
  readonly connection: WalletConnectConnection<{
    readonly accounts: readonly Address[];
    readonly chainId: number;
  }>;
};
type SharedWalletConnectFactory = {
  readonly factory: WalletConnectConnectorFn;
  readonly getConnection: (
    request: WalletConnectRequest
  ) => SharedWalletConnectConnection["connection"];
  readonly release: (request: WalletConnectRequest) => void;
};
type GetWalletConnectFactory = (
  options: CreateWalletOptions
) => SharedWalletConnectFactory;

export const createEvmWallets = (
  presentation: EvmWalletPresentationOptions
): EvmWallets => {
  let sharedFactory: SharedWalletConnectFactory | undefined;
  const getFactory: GetWalletConnectFactory = (options) => {
    if (sharedFactory) return sharedFactory;
    let sharedConnection: SharedWalletConnectConnection | undefined;
    let activeRequest: WalletConnectRequest | undefined;
    const factory = walletConnectConnector({
      metadata: options.walletConnectParameters?.metadata,
      projectId: options.projectId,
      provider: presentation.walletConnectProvider,
    });
    sharedFactory = {
      factory: (config) => {
        const ignoreAbandonedEvent = () => {};
        const inactiveEmitter = new Proxy(config.emitter, {
          get: (target, property) =>
            property === "emit"
              ? ignoreAbandonedEvent
              : Reflect.get(target, property),
        });
        return factory({
          ...config,
          get emitter() {
            return activeRequest?.emitter ?? inactiveEmitter;
          },
        });
      },
      release(request) {
        if (activeRequest === request) activeRequest = undefined;
      },
      getConnection(request) {
        activeRequest = request;
        if (sharedConnection) {
          sharedConnection.request = request;
          return sharedConnection.connection;
        }
        const shared: SharedWalletConnectConnection = {
          request,
          connection: makeWalletConnectConnection(
            Effect.gen(function* () {
              const { connector, parameters, failure } = shared.request;
              const provider = yield* Effect.tryPromise({
                try: () => connector.getProvider(),
                catch: failure,
              });
              // Until it ends the session looks alive, and its end would take
              // a new one with it.
              yield* Effect.promise(() => logoutSettled(provider)).pipe(
                Effect.timeoutOrElse({
                  duration: logoutLimit,
                  orElse: () =>
                    Effect.fail(
                      failure(new Error("The last session is still ending"))
                    ),
                })
              );
              return yield* Effect.tryPromise({
                try: () =>
                  connector.connect({
                    ...parameters,
                    withCapabilities: false,
                  }),
                catch: failure,
              });
            })
          ),
        };
        sharedConnection = shared;
        return shared.connection;
      },
    };
    return sharedFactory;
  };
  return {
    coinbaseWallet: createCoinbaseWallet(presentation),
    metaMaskWallet: createMetaMaskWallet(presentation, getFactory),
    ledgerWallet: createLedgerWallet(presentation, getFactory),
    walletConnectWallet: (options) => ({
      chainGroup: evmChainGroup,
      createConnector: (details) =>
        withWalletDetails(
          createWalletConnectConnector(
            options,
            details,
            presentation,
            getFactory
          ),
          details
        ),
      iconBackground: "#3B99FC",
      iconUrl: walletConnectIcon,
      id: "walletConnect",
      name: "WalletConnect",
      availability: { _tag: "Remote" },
    }),
  };
};

const createWalletConnectConnector =
  (
    options: CreateWalletOptions,
    details: Parameters<WalletDescriptor["createConnector"]>[0],
    presentation: EvmWalletPresentationOptions,
    getFactory: GetWalletConnectFactory
  ) =>
  (
    config: Parameters<CreateConnectorFn>[0]
  ): ReturnType<CreateConnectorFn> & WidgetConnector & ReleasableListeners => {
    const { walletConnectPresentation, runWalletEffect } = presentation;
    const sharedFactory = getFactory(options);
    const connector = sharedFactory.factory(config);

    const failure = (cause: unknown) =>
      new WalletIntegrationError({
        cause,
        message: `Could not connect ${details.walletDetails.name}`,
        operation: "evm-wallet-connect",
      });

    return {
      ...connector,
      ...asWidgetConnector({
        signer: null,
        releaseListeners: connector.releaseListeners,
      }),
      connect: (parameters) => {
        const request = {
          connector,
          emitter: config.emitter,
          parameters,
          failure,
        };
        return runWalletEffect(
          walletConnectPresentation
            .connect({
              namespace: "eip155",
              connection: sharedFactory.getConnection(request),
              subscribeUri: (publish) =>
                Effect.gen(function* () {
                  const provider = yield* Effect.tryPromise({
                    try: () => connector.getProvider(),
                    catch: failure,
                  });
                  yield* Effect.acquireRelease(
                    Effect.try({
                      try: () => {
                        provider.on("display_uri", publish);
                      },
                      catch: failure,
                    }),
                    () =>
                      Effect.sync(() =>
                        provider.removeListener("display_uri", publish)
                      )
                  );
                }),
              deepLink: (uri) =>
                (isMobileWalletEnvironment()
                  ? details.walletDetails.mobile?.getUri
                  : details.walletDetails.desktop?.getUri)?.(uri),
              appSession: () => evmAppSession,
              app: () => {
                const { mobile, name } = details.walletDetails;
                return isMobileWalletEnvironment() && mobile?.getUri
                  ? walletAppOf(name, mobile.getUri)
                  : undefined;
              },
            })
            .pipe(
              Effect.map((result) =>
                wagmiConnectResult(
                  parameters?.withCapabilities,
                  result.accounts,
                  result.chainId
                )
              ),
              Effect.onExit((exit) =>
                Exit.isFailure(exit)
                  ? Effect.sync(() => sharedFactory.release(request))
                  : Effect.void
              )
            )
        );
      },
    };
  };

export const injectedWallet: CreateWalletDescriptor = () => ({
  availability: {
    _tag: "Injected",
    detect: Effect.sync(
      () => typeof window !== "undefined" && Boolean(window.ethereum)
    ),
  },
  chainGroup: evmChainGroup,
  createConnector: (details) =>
    withWalletDetails(
      failWhenProviderMissing(
        "injected",
        injectedConnector({ shimDisconnect: true })
      ),
      details
    ),
  iconBackground: "transparent",
  iconUrl: injectedWalletIcon,
  id: "injected",
  name: "Browser Wallet",
});

const otherWalletFlag = Schema.optional(Schema.Literal(false));
const decodeLegacyMetaMask = Schema.decodeUnknownOption(
  Schema.Struct({
    isMetaMask: Schema.Literal(true),
    isBraveWallet: Schema.optional(Schema.Boolean),
    _events: Schema.optional(Schema.Unknown),
    _state: Schema.optional(Schema.Unknown),
    isApexWallet: otherWalletFlag,
    isAvalanche: otherWalletFlag,
    isBackpack: otherWalletFlag,
    isBifrost: otherWalletFlag,
    isBitKeep: otherWalletFlag,
    isBitski: otherWalletFlag,
    isBinance: otherWalletFlag,
    isBlockWallet: otherWalletFlag,
    isCoinbaseWallet: otherWalletFlag,
    isDawn: otherWalletFlag,
    isEnkrypt: otherWalletFlag,
    isExodus: otherWalletFlag,
    isFrame: otherWalletFlag,
    isFrontier: otherWalletFlag,
    isGamestop: otherWalletFlag,
    isHyperPay: otherWalletFlag,
    isImToken: otherWalletFlag,
    isKuCoinWallet: otherWalletFlag,
    isMathWallet: otherWalletFlag,
    isNestWallet: otherWalletFlag,
    isOkxWallet: otherWalletFlag,
    isOKExWallet: otherWalletFlag,
    isOneInchIOSWallet: otherWalletFlag,
    isOneInchAndroidWallet: otherWalletFlag,
    isOpera: otherWalletFlag,
    isPhantom: otherWalletFlag,
    isZilPay: otherWalletFlag,
    isPortal: otherWalletFlag,
    isxPortal: otherWalletFlag,
    isRabby: otherWalletFlag,
    isRainbow: otherWalletFlag,
    isStatus: otherWalletFlag,
    isTalisman: otherWalletFlag,
    isTally: otherWalletFlag,
    isTokenPocket: otherWalletFlag,
    isTokenary: otherWalletFlag,
    isTrust: otherWalletFlag,
    isTrustWallet: otherWalletFlag,
    isCTRL: otherWalletFlag,
    isZeal: otherWalletFlag,
    isCoin98: otherWalletFlag,
    isMEWwallet: otherWalletFlag,
    isSafeheron: otherWalletFlag,
    isSafePal: otherWalletFlag,
    isWigwam: otherWalletFlag,
    isUniswapWallet: otherWalletFlag,
    isZerion: otherWalletFlag,
    __seif: otherWalletFlag,
  })
);

const isLegacyMetaMask = (provider: unknown): boolean => {
  const metadata = decodeLegacyMetaMask(provider);
  if (Option.isNone(metadata)) return false;
  const { isBraveWallet, _events, _state } = metadata.value;
  return !isBraveWallet || Boolean(_events || _state);
};

const createMetaMaskWallet =
  (
    presentation: EvmWalletPresentationOptions,
    getFactory: GetWalletConnectFactory
  ): CreateWalletDescriptor =>
  (options) => ({
    chainGroup: evmChainGroup,
    createConnector: (details) => (config) => {
      const extensionConnector = injectedConnector({
        shimDisconnect: true,
        target: {
          id: "metaMask",
          name: "MetaMask",
          provider(window) {
            const discovered = config.providers.find(
              ({ info }) => info.rdns === "io.metamask"
            );
            if (discovered) return discovered.provider;

            const ethereum = window?.ethereum;
            if (ethereum?.providers)
              return ethereum.providers.find(isLegacyMetaMask);
            return ethereum && isLegacyMetaMask(ethereum)
              ? ethereum
              : undefined;
          },
        },
      })(config);
      const remoteConnector = createWalletConnectConnector(
        options,
        details,
        presentation,
        getFactory
      )(config);
      let activeConnector: ReturnType<CreateConnectorFn> = extensionConnector;
      const selectConnector = async () => {
        activeConnector = (await extensionConnector.getProvider())
          ? extensionConnector
          : remoteConnector;
        return activeConnector;
      };

      return {
        ...extensionConnector,
        rdns: "io.metamask",
        walletDetails: details.walletDetails,
        setup: async () => extensionConnector.setup?.(),
        async connect(parameters) {
          return connectEvmWallet(await selectConnector(), parameters);
        },
        disconnect: () => activeConnector.disconnect(),
        getAccounts: () => activeConnector.getAccounts(),
        getChainId: () => activeConnector.getChainId(),
        getProvider: () => activeConnector.getProvider(),
        async isAuthorized() {
          const connector = await selectConnector();
          return connector.isAuthorized();
        },
        switchChain: (parameters) => {
          const connector = activeConnector;
          if (!connector.switchChain) {
            throw new WalletIntegrationError({
              message: "MetaMask connector cannot switch chains",
              operation: "evm-wallet-switch-chain",
            });
          }
          return connector.switchChain(parameters);
        },
        onAccountsChanged: (accounts) =>
          activeConnector.onAccountsChanged(accounts),
        onChainChanged: (chainId) => activeConnector.onChainChanged(chainId),
        onDisconnect: (error) => activeConnector.onDisconnect(error),
        ...asWidgetConnector({
          signer: null,
          releaseListeners() {
            extensionConnector.releaseListeners();
            remoteConnector.releaseListeners();
          },
        }),
      };
    },
    iconBackground: "#fff",
    iconUrl: metaMaskWalletIcon,
    id: "metaMask",
    name: "MetaMask",
    // Connects through the extension when present, otherwise WalletConnect.
    availability: { _tag: "Remote" },
    rdns: "io.metamask",
    mobile: {
      getUri: (uri) =>
        `https://metamask.app.link/wc?uri=${encodeURIComponent(uri)}`,
    },
  });

/** The bar in which the Coinbase SDK offers to open a blocked popup again. */
const coinbaseDialogs = ".-cbwsdk-snackbar-instance";

const createCoinbaseWallet =
  (dialogs: SdkDialogOptions): CreateWalletDescriptor =>
  ({ appName, appIcon }) => ({
    chainGroup: evmChainGroup,
    createConnector: (details) =>
      ((config) => {
        const connector = createCoinbaseConnector({
          appName,
          ...(appIcon === undefined ? {} : { appLogoUrl: appIcon }),
          // The SDK otherwise posts analytics to cca-lite.coinbase.com once
          // wagmi creates it, as when checking for a stored connection.
          preference: { options: "all", telemetry: false },
        })(config);
        return {
          ...connector,
          walletDetails: details.walletDetails,
          connect: (parameters) =>
            connectBesideSdkDialogs(dialogs, coinbaseDialogs, () =>
              connectEvmWallet(connector, parameters)
            ),
          // Asking the SDK loads it, for every visitor: only the wallet used
          // last can have a connection to restore.
          isAuthorized: async () =>
            (await config.storage?.getItem("recentConnectorId")) ===
              connector.id && connector.isAuthorized(),
        };
      }) satisfies ReturnType<WalletDescriptor["createConnector"]>,
    iconBackground: "#0052FF",
    iconUrl: coinbaseWalletIcon,
    id: "coinbase",
    name: "Coinbase Wallet",
    availability: { _tag: "Remote" },
    rdns: "com.coinbase.wallet",
  });

const createLedgerWallet =
  (
    presentation: EvmWalletPresentationOptions,
    getFactory: GetWalletConnectFactory
  ): CreateWalletDescriptor =>
  (options) => ({
    chainGroup: evmChainGroup,
    createConnector: (details) =>
      withWalletDetails(
        createWalletConnectConnector(
          options,
          details,
          presentation,
          getFactory
        ),
        details
      ),
    iconBackground: "#000",
    iconUrl: ledgerWalletIcon,
    id: "ledger",
    name: "Ledger",
    availability: { _tag: "Remote" },
    rdns: "com.ledger",
    mobile: {
      getUri: (uri) =>
        /android/i.test(navigator.userAgent)
          ? uri
          : `ledgerlive://wc?uri=${encodeURIComponent(uri)}`,
    },
    desktop: {
      getUri: (uri) => `ledgerlive://wc?uri=${encodeURIComponent(uri)}`,
    },
  });
