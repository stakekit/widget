import { Effect } from "effect";

import { getProtocolChainIdentity } from "../../../../../domain/wallet/network.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { StellarWalletClient } from "../../platform/stellar-wallets-kit-platform.ts";
import {
  signedPayloadResult,
  transactionUnavailable,
} from "../transaction-signing.ts";
import type { WalletSigner } from "../wallet-signer.ts";

const { networkPassphrase } = getProtocolChainIdentity("stellar");

/** Signs as the command's owner; the wallet refuses an account it lacks. */
export const makeStellarSigner = (
  client: Pick<StellarWalletClient, "id" | "signTransaction">
): WalletSigner => ({
  signTransaction: ({ network, owner, tx }) =>
    network === "stellar"
      ? signedPayloadResult(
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
                    message:
                      "Stellar wallet returned an empty signed transaction",
                    operation: "stellar-sign-transaction",
                  })
              )
            )
        )
      : Effect.fail(transactionUnavailable(client.id)),
});
