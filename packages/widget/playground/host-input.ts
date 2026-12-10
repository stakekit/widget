/**
 * What the playground writes to `<yield-widget>`: the setup's Host
 * Configuration, the stored connection settings and the host wallet.
 *
 * The view writes these on every render, and the element is written only
 * where a value is not `===` the last one, so every value here keeps its
 * identity while it is unchanged.
 */
import type {
  SKBorrowWallet,
  SupportedSKChainIds,
} from "../src/public-api/types.ts";
import {
  type ConnectionSettings,
  connectionFields,
} from "./connection-settings.ts";
import { hostValue } from "./host-fields.ts";
import type { PlaygroundSetup } from "./playground-setup.ts";

/** Fields the link must not set: the connection's, and the wallet mode's. */
const notFromLink: ReadonlyArray<string> = [
  ...connectionFields,
  "externalProviders",
];

/**
 * The Host Configuration of a setup, without `externalProviders`. The link
 * is unchecked JSON, so a crafted link could point the API URL elsewhere and
 * receive the API key: connection fields come only from storage.
 */
export const toHostInput = (
  setup: PlaygroundSetup,
  connection: ConnectionSettings,
  envApiKey: string | undefined
): Readonly<Record<string, unknown>> => {
  const fromLink = Object.entries(setup.configuration).flatMap(
    ([field, value]) => {
      if (notFromLink.includes(field)) {
        console.warn(`[playground] Ignoring ${field} from the link`);
        return [];
      }
      return [[field, hostValue(field, value)] as const];
    }
  );
  const apiKey = connection.apiKey === "" ? envApiKey : connection.apiKey;
  const stored = connectionFields.flatMap((field) => {
    const value = field === "apiKey" ? apiKey : connection[field];
    return value === undefined || value === "" ? [] : [[field, value] as const];
  });
  return Object.fromEntries([...fromLink, ...stored]);
};

/** A host wallet's account and chain, as the playground wallet reports them. */
export type HostWalletConnection = Readonly<{
  address: string;
  chainId: SupportedSKChainIds | undefined;
}>;

/** The chains the playground host wallet offers the widget's `switchChain`. */
const hostWalletChainIds: ReadonlyArray<SupportedSKChainIds> = [
  1, 10, 137, 8453, 42161, 43114,
];

type ExternalProviders = Readonly<{
  type: "generic";
  provider: SKBorrowWallet;
  currentAddress: string;
  currentChain?: SupportedSKChainIds;
  supportedChainIds: ReadonlyArray<SupportedSKChainIds>;
}>;

const lastExternalProviders = new WeakMap<
  SKBorrowWallet,
  Readonly<{ key: string; value: ExternalProviders }>
>();

/**
 * The `externalProviders` value for a host wallet's connection: the same
 * object while the account and chain stay, a new one when either changes.
 */
export const externalProvidersFor = (
  provider: SKBorrowWallet,
  { address, chainId }: HostWalletConnection
): ExternalProviders => {
  const key = `${address}:${String(chainId)}`;
  const last = lastExternalProviders.get(provider);
  if (last?.key === key) return last.value;
  const value: ExternalProviders = {
    type: "generic",
    provider,
    currentAddress: address,
    ...(chainId !== undefined && { currentChain: chainId }),
    supportedChainIds: hostWalletChainIds,
  };
  lastExternalProviders.set(provider, { key, value });
  return value;
};
