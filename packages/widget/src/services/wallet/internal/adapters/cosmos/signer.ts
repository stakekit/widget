import { SignDoc, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { Effect, Result } from "effect";
import { Base64, Hex } from "effect/encoding";

import type { WalletScopeOwner } from "../../../../../domain/wallet/wallet-scope.ts";
import {
  type WalletCapabilityUnavailableError,
  WalletIntegrationError,
  WalletOwnerMismatchError,
} from "../../../wallet-errors.ts";
import {
  signedPayloadResult,
  transactionUnavailable,
} from "../transaction-signing.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import type { CosmosChainsMap } from "./chains.ts";
import type {
  CosmosChainWallet,
  CosmosWalletConnection,
} from "./cosmos-connector-meta.ts";

const signingError = (message: string) => (cause: unknown) =>
  new WalletIntegrationError({
    cause,
    message,
    operation: "cosmos-sign-direct",
  });

const signDocument = (wallet: CosmosChainWallet, tx: string) =>
  Effect.try({
    try: () => SignDoc.decode(Result.getOrThrow(Hex.decode(tx))),
    catch: signingError("Invalid Cosmos sign document"),
  }).pipe(
    Effect.flatMap(wallet.signDirect),
    Effect.flatMap(({ signature, signed }) =>
      Effect.try({
        // The wallet may modify the document; encode what it signed.
        try: () =>
          Hex.encode(
            TxRaw.encode({
              authInfoBytes: signed.authInfoBytes,
              bodyBytes: signed.bodyBytes,
              signatures: [
                Result.getOrThrow(Base64.decode(signature.signature)),
              ],
            }).finish()
          ),
        catch: signingError("Invalid Cosmos signature"),
      })
    )
  );

/**
 * Signs with the account the wallet has when the command starts. The wallet
 * may have moved to another one that Wallet State does not show yet, so it
 * must still be the command's owner.
 */
export const makeCosmosSigner = ({
  connectorId,
  cosmosChainsMap,
  currentConnection,
}: {
  readonly connectorId: string;
  readonly cosmosChainsMap: Partial<CosmosChainsMap>;
  readonly currentConnection: () => CosmosWalletConnection | null;
}): WalletSigner => {
  const ownedWallet = (
    owner: WalletScopeOwner
  ): Effect.Effect<
    CosmosChainWallet,
    WalletCapabilityUnavailableError | WalletOwnerMismatchError
  > => {
    const connection = currentConnection();
    if (!connection) return Effect.fail(transactionUnavailable(connectorId));
    const chain = Object.values(cosmosChainsMap).find(
      ({ network }) => network === owner.network
    )?.chain;
    if (chain?.chainId !== connection.wallet.chainId) {
      return Effect.fail(
        new WalletOwnerMismatchError({
          operation: "transaction",
          reason: "network-changed",
        })
      );
    }
    return connection.address === owner.address
      ? Effect.succeed(connection.wallet)
      : Effect.fail(
          new WalletOwnerMismatchError({
            operation: "transaction",
            reason: "account-changed",
          })
        );
  };

  return {
    signTransaction: ({ owner, tx }) =>
      Effect.suspend(() => ownedWallet(owner)).pipe(
        Effect.flatMap((wallet) =>
          signedPayloadResult(signDocument(wallet, tx))
        )
      ),
  };
};
