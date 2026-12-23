import { Effect } from "effect";

import { isEvmWalletNetwork } from "../../../../domain/wallet/network.ts";
import type {
  WalletSignBorrowTypedDataInput,
  WalletSignMessageInput,
  WalletSignPermitInput,
} from "../../wallet-commands.ts";
import { WalletCapabilityUnavailableError } from "../../wallet-errors.ts";
import type { NormalizedWalletState } from "../../wallet-state.ts";
import type { WalletSignTransactionInput } from "../../wallet-transactions.ts";
import { makeWagmiSigner } from "../adapters/evm/signer.ts";
import {
  type OwnedSigningInput,
  type WalletSigner,
  widgetConnectorParts,
} from "../adapters/wallet-signer.ts";
import type { WagmiActions } from "./wagmi-actions.ts";

export type WalletRoutingContext = {
  readonly actions: WagmiActions;
  readonly state: NormalizedWalletState;
};

const unavailable = (
  capability: "message" | "transaction" | "typed-data",
  state: NormalizedWalletState
) =>
  new WalletCapabilityUnavailableError({
    capability,
    connectorId: state.connector?.id ?? null,
  });

/** Who signs for the connected wallet: its own signer, or wagmi on EVM. */
const connectedSigner = ({
  actions,
  state,
}: WalletRoutingContext): WalletSigner | undefined => {
  if (state.status !== "connected") return undefined;
  const signer = widgetConnectorParts(state.connector)?.signer;
  if (signer) return signer;
  return isEvmWalletNetwork(state.network)
    ? makeWagmiSigner(actions)
    : undefined;
};

export const routeWalletMessage = Effect.fn("routeWalletMessage")(function* (
  routing: WalletRoutingContext,
  input: OwnedSigningInput<WalletSignMessageInput>
) {
  const sign = connectedSigner(routing)?.signMessage;
  if (!sign) return yield* unavailable("message", routing.state);
  return yield* sign(input);
});

export const routeWalletTypedData = Effect.fn("routeWalletTypedData")(
  function* (
    routing: WalletRoutingContext,
    input: OwnedSigningInput<WalletSignBorrowTypedDataInput>
  ) {
    const sign = connectedSigner(routing)?.signTypedData;
    if (!sign) return yield* unavailable("typed-data", routing.state);
    return yield* sign(input);
  }
);

export const canRouteWalletPermit = (routing: WalletRoutingContext) =>
  connectedSigner(routing)?.signPermit !== undefined;

export const routeWalletPermit = Effect.fn("routeWalletPermit")(function* (
  routing: WalletRoutingContext,
  input: OwnedSigningInput<WalletSignPermitInput>
) {
  const sign = connectedSigner(routing)?.signPermit;
  if (!sign) return yield* unavailable("typed-data", routing.state);
  return yield* sign(input);
});

export const routeWalletTransaction = Effect.fn("routeWalletTransaction")(
  function* (
    routing: WalletRoutingContext,
    input: OwnedSigningInput<WalletSignTransactionInput>
  ) {
    const signer = connectedSigner(routing);
    if (!signer) return yield* unavailable("transaction", routing.state);
    return yield* signer.signTransaction(input);
  }
);
