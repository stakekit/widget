import type { Connector } from "@wagmi/core";
import type { Effect } from "effect";

import type { WalletSignature } from "../../../../domain/identity/identifiers.ts";
import type { WalletScopeOwner } from "../../../../domain/wallet/wallet-scope.ts";
import type {
  WalletSignBorrowTypedDataInput,
  WalletSignMessageInput,
  WalletSignPermitInput,
} from "../../wallet-commands.ts";
import type { WalletSignFailure } from "../../wallet-errors.ts";
import type {
  WalletSignTransactionInput,
  WalletTransactionResult,
} from "../../wallet-transactions.ts";

/** A signing command with the Wallet Scope Owner it was checked against. */
export type OwnedSigningInput<Input> = Input & {
  readonly owner: WalletScopeOwner;
};

/**
 * How a connected wallet signs for the Widget. It recognizes its own
 * wallet's Cancelled Wallet Request; an absent method is a capability the
 * wallet lacks. A signer that reads its account when a command starts compares
 * it with `owner` before asking the wallet.
 */
export type WalletSigner = {
  readonly signTransaction: (
    input: OwnedSigningInput<WalletSignTransactionInput>
  ) => Effect.Effect<WalletTransactionResult, WalletSignFailure>;
  readonly signMessage?: (
    input: OwnedSigningInput<WalletSignMessageInput>
  ) => Effect.Effect<WalletSignature, WalletSignFailure>;
  readonly signTypedData?: (
    input: OwnedSigningInput<WalletSignBorrowTypedDataInput>
  ) => Effect.Effect<WalletSignature, WalletSignFailure>;
  readonly signPermit?:
    | ((
        input: OwnedSigningInput<WalletSignPermitInput>
      ) => Effect.Effect<WalletSignature, WalletSignFailure>)
    | undefined;
};

type WidgetConnectorParts = {
  /** `null` when wagmi signs for the connector, as for any EVM one. */
  readonly signer: WalletSigner | null;
  /**
   * Stops listening to the wallet. It runs when the Widget Instance ends and
   * is not a logout: sessions and saved connections stay.
   */
  readonly releaseListeners: () => void;
};

// Only `asWidgetConnector` can add this key, and wagmi keeps it when it spreads
// a connector.
const widgetConnector: unique symbol = Symbol(
  "@stakekit/widget/WidgetConnector"
);

/** What every connector the widget builds carries beside wagmi's interface. */
export type WidgetConnector = {
  readonly [widgetConnector]: WidgetConnectorParts;
};

export const asWidgetConnector = (
  parts: WidgetConnectorParts
): WidgetConnector => ({ [widgetConnector]: parts });

const isWidgetConnector = (
  connector: Connector
): connector is Connector & WidgetConnector => widgetConnector in connector;

/** The connector's signer and release; none on a connector wagmi made. */
export const widgetConnectorParts = (
  connector: Connector
): WidgetConnectorParts | undefined =>
  isWidgetConnector(connector) ? connector[widgetConnector] : undefined;
