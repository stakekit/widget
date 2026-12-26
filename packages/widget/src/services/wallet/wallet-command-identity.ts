import { Schema } from "effect";

import {
  isEvmWalletNetwork,
  WalletNetwork,
  WalletRoutingId,
} from "../../domain/wallet/network.ts";
import type { NormalizedWalletState } from "./wallet-state.ts";

/** The wallet a wallet command was issued for, which it checks before acting. */
export const WalletCommandIdentity = Schema.Struct({
  address: Schema.NullOr(Schema.String),
  chainId: Schema.NullOr(WalletRoutingId),
  connectorUid: Schema.NullOr(Schema.String),
  network: Schema.NullOr(WalletNetwork),
  status: Schema.Literals([
    "connected",
    "connecting",
    "disconnected",
    "unsupported",
  ]),
});
export type WalletCommandIdentity = typeof WalletCommandIdentity.Type;

export const walletCommandIdentity = (
  state: NormalizedWalletState
): WalletCommandIdentity => ({
  address:
    state.status === "connected" && isEvmWalletNetwork(state.network)
      ? state.address.toLowerCase()
      : state.address,
  chainId: state.chain?.id ?? null,
  connectorUid: state.connector?.uid ?? null,
  network: state.network,
  status: state.status,
});

export const sameWalletCommandIdentity = (
  first: WalletCommandIdentity,
  second: WalletCommandIdentity
): boolean =>
  first.status === second.status &&
  first.address === second.address &&
  first.chainId === second.chainId &&
  first.connectorUid === second.connectorUid &&
  first.network === second.network;
