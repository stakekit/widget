import type { YieldId } from "../../domain/identity/identifiers.ts";
import type {
  SKBorrowExternalProviders,
  SKExternalProviders,
  SKRawExternalProviders,
} from "../../domain/wallet/contract.ts";
import type { WalletRoutingId } from "../../domain/wallet/network.ts";

/**
 * A Raw External Provider with its networks as Wallet Routing IDs, which wagmi
 * and Wallet State route by. The host itself is only told their names.
 */
export type RawExternalProviderSnapshot = Pick<
  SKRawExternalProviders,
  "currentAddress" | "initToken" | "provider" | "publicKeys" | "type"
> & {
  /** Borrow with a Raw External Provider is a configuration error. */
  readonly borrow: false;
  /** For a network the widget has no wallet network for, an id of no chain. */
  readonly currentChain?: WalletRoutingId;
  readonly supportedChainIds?: ReadonlyArray<WalletRoutingId>;
  readonly enterableYieldIds?: ReadonlySet<YieldId>;
};

/**
 * Host external provider captured at the configuration boundary. `borrow` is
 * decided there from `borrowEnabled`, never from host-provided flags.
 */
export type ExternalProviderSnapshot =
  | (Omit<SKBorrowExternalProviders, "provider"> & {
      readonly borrow: false;
      readonly provider:
        | SKExternalProviders["provider"]
        | SKBorrowExternalProviders["provider"];
    })
  | (Readonly<SKBorrowExternalProviders> & { readonly borrow: true })
  | RawExternalProviderSnapshot;

/** The yields the host lets the user enter; undefined for all of them. */
export const enterableYieldsOf = (
  host: ExternalProviderSnapshot | undefined
): ReadonlySet<YieldId> | undefined =>
  host?.type === "raw" ? host.enterableYieldIds : undefined;

/** Whether the host, not the API, closes `yieldId` to entering, as it says now. */
export const hostClosesYield = (
  host: ExternalProviderSnapshot | undefined,
  yieldId: YieldId
): boolean => enterableYieldsOf(host)?.has(yieldId) === false;

/**
 * Whether the user can ask the host to connect a wallet, or to choose another
 * account: a Raw External Provider with `connect`.
 */
export const canAskHostToConnect = (
  host: ExternalProviderSnapshot | undefined
): boolean => host?.type === "raw" && host.provider.connect !== undefined;
