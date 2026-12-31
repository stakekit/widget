import type { Connector } from "@wagmi/core";
import { Schema } from "effect";

import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import type { WalletNetwork } from "../../src/domain/wallet/network.ts";
import {
  type WalletSigner,
  widgetConnectorParts,
} from "../../src/services/wallet/internal/adapters/wallet-signer.ts";

/** A yield transaction signed for `address`, as the router hands it to a signer. */
export const ownedTransaction = (input: {
  readonly address: string;
  readonly network: WalletNetwork;
  readonly tx: string;
}) => ({
  execution: Symbol("Execution"),
  family: "yield" as const,
  ledgerHwAppId: null,
  network: input.network,
  owner: {
    address: Schema.decodeSync(WalletAddress)(input.address),
    network: input.network,
  },
  tx: input.tx,
  txMeta: {} as never,
});

/** Signs with the Wallet Signer the widget's `connector` carries. */
export const signWithConnector = (
  connector: object,
  input: Parameters<typeof ownedTransaction>[0]
): ReturnType<WalletSigner["signTransaction"]> => {
  const signer = widgetConnectorParts(connector as Connector)?.signer;
  if (!signer) throw new Error("The connector has no signer of its own");
  return signer.signTransaction(ownedTransaction(input));
};
