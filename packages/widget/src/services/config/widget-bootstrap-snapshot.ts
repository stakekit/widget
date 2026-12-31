import { Equal } from "effect";

import type { ExternalProviderSnapshot } from "./external-provider-snapshot.ts";
import type { HostProfile } from "./host-profile.ts";
import type { WidgetConfig } from "./widget-config-model.ts";

export type ApplicationApiIdentity = {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly borrowApiUrl: string;
  readonly yieldsApiUrl: string;
};

type WidgetWalletSnapshot = {
  readonly chainIconMapping: WidgetConfig["chainIconMapping"];
  readonly disableInjectedProviderDiscovery: boolean;
  readonly externalProviderInitToken: ExternalProviderSnapshot["initToken"];
  readonly hasExternalProvider: boolean;
  readonly institutionalWallets: boolean;
  readonly isLedgerLive: boolean;
  readonly isSafe: boolean;
  readonly mapWalletFn: WidgetConfig["mapWalletFn"];
  readonly tonConnectManifestUrl: string | undefined;
  readonly walletCatalogue: HostProfile["walletCatalogue"];
  readonly walletPolicy: WidgetConfig["walletPolicy"];
};

/** What Wallet Bootstrap reads from the Widget Configuration, once. */
export type WidgetBootstrapSnapshot = {
  readonly api: ApplicationApiIdentity;
  readonly wallet: WidgetWalletSnapshot;
};

export const selectWidgetBootstrapSnapshot = (
  settings: WidgetConfig
): WidgetBootstrapSnapshot => ({
  api: {
    apiKey: settings.apiKey,
    baseUrl: settings.baseUrl,
    borrowApiUrl: settings.borrowApiUrl,
    yieldsApiUrl: settings.yieldsApiUrl,
  },
  wallet: {
    chainIconMapping: settings.chainIconMapping,
    disableInjectedProviderDiscovery: settings.disableInjectedProviderDiscovery,
    externalProviderInitToken: settings.externalProviders?.initToken,
    hasExternalProvider: settings.externalProviders !== undefined,
    institutionalWallets:
      settings.institutionalWallets ||
      settings.hostProfile.forcesInstitutionalWallets,
    isLedgerLive: settings.isLedgerLive,
    isSafe: settings.isSafe,
    mapWalletFn: settings.mapWalletFn,
    tonConnectManifestUrl: settings.tonConnectManifestUrl,
    walletCatalogue: settings.hostProfile.walletCatalogue,
    walletPolicy: settings.walletPolicy,
  },
});

const walletSnapshotKeys = [
  "chainIconMapping",
  "disableInjectedProviderDiscovery",
  "externalProviderInitToken",
  "hasExternalProvider",
  "institutionalWallets",
  "isLedgerLive",
  "isSafe",
  "mapWalletFn",
  "tonConnectManifestUrl",
  "walletCatalogue",
  "walletPolicy",
] as const satisfies ReadonlyArray<keyof WidgetWalletSnapshot>;

type WalletConfigDifference = {
  readonly material: ReadonlyArray<keyof WidgetWalletSnapshot>;
  readonly opaque: ReadonlyArray<keyof WidgetWalletSnapshot>;
};

export const diffWidgetWalletConfig = (
  next: WidgetWalletSnapshot,
  bootstrapped: WidgetWalletSnapshot
): WalletConfigDifference => {
  const isOpaque = (key: keyof WidgetWalletSnapshot) =>
    typeof next[key] === "function" || typeof bootstrapped[key] === "function";
  const changed = walletSnapshotKeys.filter(
    (key) => !Equal.equals(next[key], bootstrapped[key])
  );

  return {
    material: changed.filter((key) => !isOpaque(key)),
    opaque: changed.filter(isOpaque),
  };
};
