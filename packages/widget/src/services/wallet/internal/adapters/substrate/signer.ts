import type { SignerPayloadJSON } from "@polkadot/types/types";
import { Effect, Schema } from "effect";
import { Hex } from "effect/encoding";

import {
  WalletDecodeError,
  type WalletIntegrationError,
} from "../../../wallet-errors.ts";
import { signedPayloadResult } from "../transaction-signing.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import type { encodeSignedExtrinsic } from "./extrinsic-encoding.ts";
import {
  substrateSigningError,
  type SubstrateWallet,
} from "./substrate-connector-meta.ts";
import { substratePayloadCodec } from "./transaction.ts";

export type EncodeSignedExtrinsic = typeof encodeSignedExtrinsic;

const decodePayload = Schema.decodeEffect(
  Schema.fromJsonString(substratePayloadCodec)
);

export const makeSubstrateSigner = ({
  encodeSignedExtrinsic,
  wallet,
}: {
  /** Loads the encoder, for wallets that return only a signature. */
  readonly encodeSignedExtrinsic: Effect.Effect<
    EncodeSignedExtrinsic,
    WalletIntegrationError
  >;
  readonly wallet: Pick<SubstrateWallet, "signPayload">;
}): WalletSigner => {
  const signExtrinsic = Effect.fn("signSubstrateExtrinsic")(function* (
    tx: SignerPayloadJSON,
    metadataRpc: string
  ) {
    const { signature, signedTransaction } = yield* wallet.signPayload({
      ...tx,
      withSignedTransaction: true,
    });
    if (signedTransaction) {
      return typeof signedTransaction === "string"
        ? signedTransaction
        : `0x${Hex.encode(signedTransaction)}`;
    }
    const encode = yield* encodeSignedExtrinsic;
    return yield* Effect.try({
      try: () => encode({ metadataRpc, signature, tx }),
      catch: substrateSigningError,
    });
  });

  return {
    signTransaction: ({ tx }) =>
      decodePayload(tx).pipe(
        Effect.mapError((cause) => new WalletDecodeError({ cause })),
        Effect.flatMap((payload) =>
          signedPayloadResult(
            signExtrinsic(
              {
                ...payload.tx,
                signedExtensions: [...payload.tx.signedExtensions],
              },
              payload.metadataRpc
            )
          )
        )
      ),
  };
};
