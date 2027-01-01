import type { AppKit } from "@reown/appkit/core";
import type { AppKitNetwork } from "@reown/appkit/networks";
import { Data } from "effect";
import { mainnet } from "viem/chains";

import { getProtocolChainIdentity } from "../../../../domain/wallet/network.ts";
import { config } from "../../../../shared/config/widget-defaults.ts";
import { compositeKey } from "../../../../shared/lib/composite-key.ts";
import {
  walletConnectStorage,
  walletConnectStoragePrefixes,
} from "./wallet-storage.ts";

/**
 * WalletConnect clients for the page, shared by every Widget Instance it
 * mounts (issue 34). This module's state lives as long as the document.
 *
 * Each client keeps listeners on WalletConnect's page-wide core, which the
 * SDK never tears down, and none of them has a destroy API: dropping one
 * would free nothing, and the next mount would build another set. So each is
 * built once, on first need, and kept for the page's life. A Widget Instance
 * keeps only its own listeners and subscriptions on them and drops those when
 * it closes.
 */

/**
 * One promise per key of its input for the page's life. A failed init is
 * forgotten, so the next caller retries.
 */
export const memoizeForPage = <I, A>(
  key: (input: I) => string,
  init: (input: I) => Promise<A>
): ((input: I) => Promise<A>) => {
  const loaded = new Map<string, Promise<A>>();
  return (input) => {
    const inputKey = key(input);
    const existing = loaded.get(inputKey);
    if (existing) return existing;
    const loading = init(input);
    loaded.set(inputKey, loading);
    loading.catch(() => {
      if (loaded.get(inputKey) === loading) loaded.delete(inputKey);
    });
    return loading;
  };
};

export type WalletConnectMetadata = Readonly<{
  name: string;
  description: string;
  url: string;
  icons: ReadonlyArray<string>;
}>;

/** What an EVM WalletConnect provider is initialized with. */
export type EvmProviderOptions = Readonly<{
  storagePrefix: string;
  projectId: string;
  metadata: WalletConnectMetadata | undefined;
  /** At least one chain. */
  chains: ReadonlyArray<number>;
  /** The RPC URL of each chain in `chains`. */
  rpcMap: Readonly<Record<number, string>>;
}>;

/**
 * Identifies providers built with the same options: chains are a set, and
 * each is taken with its RPC URL.
 */
const evmProviderKey = ({
  storagePrefix,
  projectId,
  metadata,
  chains,
  rpcMap,
}: EvmProviderOptions) =>
  compositeKey([
    storagePrefix,
    projectId,
    metadata
      ? [metadata.name, metadata.description, metadata.url, metadata.icons]
      : null,
    chains
      .toSorted((a, b) => a - b)
      .map((chain) => [chain, rpcMap[chain] ?? null]),
  ]);

/**
 * One EVM provider per distinct options for the page: a remount with the
 * same configuration reuses it, another configuration builds its own.
 */
export const pageEvmProviders = <Provider>(
  init: (options: EvmProviderOptions) => Promise<Provider>
): ((options: EvmProviderOptions) => Promise<Provider>) =>
  memoizeForPage(evmProviderKey, init);

const initEthereumProvider = async ({
  storagePrefix,
  projectId,
  metadata,
  chains,
  rpcMap,
}: EvmProviderOptions) => {
  const [chain, ...otherChains] = chains;
  if (chain === undefined)
    throw new Error("A WalletConnect provider needs a chain");
  // The SDK loads only when a WalletConnect wallet is set up.
  const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
  const provider = await EthereumProvider.init({
    customStoragePrefix: storagePrefix,
    // Its provider records apart from a host's: the UniversalProvider deletes
    // every unprefixed one when its own client holds no session.
    storage: walletConnectStorage(storagePrefix),
    disableProviderPing: true,
    ...(metadata && { metadata: { ...metadata, icons: [...metadata.icons] } }),
    optionalChains: [chain, ...otherChains],
    projectId,
    rpcMap: { ...rpcMap },
    showQrModal: false,
  });
  // Every Widget Instance the page mounts adds its own listeners.
  provider.events.setMaxListeners(Number.POSITIVE_INFINITY);
  return provider;
};

// The non-EVM networks AppKit's chooser filters wallets by. They are defined
// here because `@reown/appkit/networks` re-exports every viem chain.
const solanaNetwork = {
  id: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  chainNamespace: "solana",
  caipNetworkId: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  name: "Solana",
  nativeCurrency: { name: "Solana", symbol: "SOL", decimals: 9 },
  rpcUrls: { default: { http: ["https://rpc.walletconnect.org/v1"] } },
} satisfies AppKitNetwork;

const tronNetwork = {
  id: "0x2b6653dc",
  chainNamespace: "tron",
  caipNetworkId: "tron:0x2b6653dc",
  name: "TRON",
  nativeCurrency: { name: "TRX", symbol: "TRX", decimals: 6 },
  rpcUrls: { default: { http: ["https://rpc.walletconnect.org/v1"] } },
} satisfies AppKitNetwork;

// The explorer registers Polkadot and Bittensor wallets under the relay chain,
// not the Asset Hub that proposals and signing name. This only filters wallets.
const polkadotRelayChainId = "91b171bb158e2d3848fa23a9f1c25182";
const polkadotNetwork = {
  id: polkadotRelayChainId,
  chainNamespace: "polkadot",
  caipNetworkId: `polkadot:${polkadotRelayChainId}`,
  name: "Polkadot",
  nativeCurrency: { name: "Polkadot", symbol: "DOT", decimals: 10 },
  rpcUrls: { default: { http: ["https://rpc.polkadot.io"] } },
} satisfies AppKitNetwork;

/**
 * AppKit with the provider it presents pairings through. AppKit's
 * controllers and modal element are SDK globals without a destroy API, so
 * there is one for the page; each presentation owns only its requests and
 * state subscriptions.
 */
const createPageAppKit = async (): Promise<AppKit> => {
  const [{ createAppKit }, { UniversalProvider }] = await Promise.all([
    import("@reown/appkit/core"),
    import("@walletconnect/universal-provider"),
  ]);
  const cosmosChainId = getProtocolChainIdentity("cosmos").chainId;
  const cosmosNetwork = {
    id: cosmosChainId,
    chainNamespace: "cosmos",
    caipNetworkId: `cosmos:${cosmosChainId}`,
    name: "Cosmos Hub",
    nativeCurrency: { name: "Cosmos", symbol: "ATOM", decimals: 6 },
    rpcUrls: { default: { http: ["https://cosmos-rpc.publicnode.com"] } },
  } satisfies AppKitNetwork;
  const metadata = {
    description: config.appName,
    icons: config.appIcon ? [config.appIcon] : [],
    name: config.appName,
    url: window.location.origin,
  };
  // AppKit only renders QR/explorer UI. Without its own storage prefix it
  // would share the SDK-default `wc@2:` store with other WalletConnect
  // integrations, and its `open()` no-ops while it sees their sessions.
  // Nothing connects through this provider.
  const universalProvider = await UniversalProvider.init({
    customStoragePrefix: walletConnectStoragePrefixes.presentation,
    storage: walletConnectStorage(walletConnectStoragePrefixes.presentation),
    projectId: config.walletConnectV2.projectId,
  });
  return createAppKit({
    manualWCControl: true,
    metadata,
    universalProvider,
    networks: [
      mainnet,
      solanaNetwork,
      tronNetwork,
      cosmosNetwork,
      polkadotNetwork,
    ],
    // AppKit cannot chain-filter Stellar. Featured wallets remain discoverable
    // in its generic manual chooser without pretending Stellar is an EVM chain.
    featuredWalletIds: [
      "997a355c8f682468706a76cff1b004a7115f505fb962dac54b6e9b442dd1c380",
      "76a3d548a08cf402f5c7d021f24fd2881d767084b387a5325df88bc3d4b6f21b",
      "9c78aee7d8a771255942334d06d2cbab89e2178ee49fee4ea3b6c78032fcac76",
    ],
    projectId: config.walletConnectV2.projectId,
    themeVariables: { "--w3m-z-index": 999999999 },
  });
};

const loadAppKit = memoizeForPage(() => "appkit", createPageAppKit);

/** The page's modal belongs to another AppKit, such as the host's own. */
export class AppKitModalTakenError extends Data.TaggedError(
  "AppKitModalTakenError"
) {}

const modalTag = "w3m-modal";

/** The page's modal element, by the AppKit that was seen to draw in it. */
const drawnModals = new WeakMap<AppKit, HTMLElement>();

/**
 * Whether `appKit` can draw its modal. A page has one definition of the modal
 * element, which draws the AppKit it came with, and AppKit adds no element
 * beside another's: opening then changes a state nobody draws. It also makes
 * no second element once its own left the page.
 */
export const canDrawAppKit = (appKit: AppKit) => {
  const drawn = drawnModals.get(appKit);
  return drawn ? drawn.isConnected : customElements.get(modalTag) === undefined;
};

/**
 * The element an open `appKit` draws in; none when another AppKit defined it
 * while this one loaded. The element marks itself as its own AppKit opens.
 */
export const drawnAppKitModal = (appKit: AppKit) => {
  const element = document.querySelector<HTMLElement>(modalTag);
  if (!element?.classList.contains("open")) return undefined;
  drawnModals.set(appKit, element);
  return element;
};

/** The page's WalletConnect clients, built on first need. */
export const walletConnectPageClients = {
  evmProvider: pageEvmProviders(initEthereumProvider),
  appKit: () => loadAppKit(undefined),
};
