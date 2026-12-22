import { Effect } from "effect";

import { getProtocolChainIdentity } from "../../../../../domain/wallet/network.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { StellarWalletClient } from "../../platform/stellar-wallets-kit-platform.ts";
import {
  requireOwnerAccount,
  signedPayloadResult,
  transactionUnavailable,
} from "../transaction-signing.ts";
import type { WalletSigner } from "../wallet-signer.ts";

const { networkPassphrase } = getProtocolChainIdentity("stellar");

export const makeStellarSigner = (
  client: Pick<StellarWalletClient, "id" | "signTransaction">,
  currentAddress: () => string | null
): WalletSigner => ({
  signTransaction: Effect.fn("signStellarTransaction")(function* ({
    network,
    owner,
    tx,
  }) {
    if (network !== "stellar") return yield* transactionUnavailable(client.id);
    yield* requireOwnerAccount("transaction", owner, currentAddress());

    return yield* signedPayloadResult(
      client
        .signTransaction({
          address: owner.address,
          networkPassphrase,
          transactionXdr: tx,
        })
        .pipe(
          Effect.map(({ signedTxXdr }) => signedTxXdr),
          Effect.filterOrFail(
            (signedTxXdr) => signedTxXdr.trim().length > 0,
            () =>
              new WalletIntegrationError({
                message: "Stellar wallet returned an empty signed transaction",
                operation: "stellar-sign-transaction",
              })
          )
        )
    );
  }),
});
