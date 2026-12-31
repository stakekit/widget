import { Effect, Predicate, Schema, SchemaTransformation } from "effect";

import { WalletIntegrationError } from "../../../wallet-errors.ts";
import { makeWalletConnectAttempts } from "../../platform/wallet-connect-attempts.ts";
import {
  CaipChainId,
  caipAddresses,
  type WalletConnectProtocol,
  type WalletConnectSession,
} from "../../platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import {
  type SignedTronTransaction,
  signedTronTransactionCodec,
  type UnsignedTronTransaction,
} from "./transaction.ts";
import type { TronWallet } from "./tron-connector-meta.ts";

/** CAIP-2 id of Tron mainnet, the only Tron network the widget configures. */
const mainnet = Schema.decodeSync(CaipChainId)("tron:0x2b6653dc");

// Wallets answer with the signed transaction, bare or in a `result` envelope.
const SignTransactionResponse = Schema.Union([
  Schema.Struct({ result: signedTronTransactionCodec }).pipe(
    Schema.decodeTo(
      signedTronTransactionCodec,
      SchemaTransformation.transform({
        decode: ({ result }) => result,
        encode: (result) => ({ result }),
      })
    )
  ),
  signedTronTransactionCodec,
]);

const mainnetAddress = (session: WalletConnectSession) =>
  caipAddresses(session.accounts, mainnet)[0];

type Connection = Readonly<{
  session: WalletConnectSession;
  address: string;
  unsubscribeEnded: () => void;
}>;

/** A Tron wallet reached through the shared WalletConnect protocol. */
export const makeTronWalletConnect = ({
  walletConnectProtocol: protocol,
  runWalletEffect,
}: {
  readonly walletConnectProtocol: WalletConnectProtocol;
  readonly runWalletEffect: RunWalletEffect;
}): TronWallet => {
  const endedListeners = new Set<() => void>();
  let connection: Connection | undefined;
  const attempts = makeWalletConnectAttempts(
    () =>
      new WalletIntegrationError({
        message: "Tron connection superseded",
        operation: "tron-connect",
      })
  );

  const restoredSession = protocol
    .sessions("tron")
    .pipe(
      Effect.map((sessions) =>
        sessions.find((session) => mainnetAddress(session) !== undefined)
      )
    );

  const release = () => {
    connection?.unsubscribeEnded();
    connection = undefined;
  };

  return {
    address: () => connection?.address ?? null,
    isAuthorized: () =>
      runWalletEffect(
        restoredSession.pipe(Effect.map(Predicate.isNotUndefined))
      ),
    connect: ({ isReconnecting }) =>
      runWalletEffect(
        attempts.run(
          Effect.gen(function* () {
            const session = yield* restoredSession.pipe(
              Effect.filterOrElse(Predicate.isNotUndefined, () =>
                isReconnecting
                  ? Effect.fail(
                      new WalletIntegrationError({
                        message: "No Tron WalletConnect session to restore",
                        operation: "tron-reconnect",
                      })
                    )
                  : protocol.connect({
                      namespace: "tron",
                      chains: [mainnet],
                      requiredMethods: [],
                      optionalMethods: [
                        "tron_signTransaction",
                        "tron_signMessage",
                      ],
                    })
              )
            );
            const address = mainnetAddress(session);
            if (address === undefined) {
              return yield* new WalletIntegrationError({
                message: "No Tron mainnet account approved",
                operation: "tron-connect",
              });
            }
            release();
            connection = {
              session,
              address,
              unsubscribeEnded: protocol.subscribeEnded(session.topic, () => {
                release();
                for (const listener of endedListeners) listener();
              }),
            };
          })
        )
      ),
    disconnect: () =>
      runWalletEffect(
        attempts.interrupt.pipe(
          Effect.andThen(() => {
            const topic = connection?.session.topic;
            release();
            return topic ? protocol.disconnect(topic) : Effect.void;
          })
        )
      ),
    signTransaction: (transaction: UnsignedTronTransaction) =>
      runWalletEffect(
        Effect.gen(function* () {
          if (!connection) {
            return yield* new WalletIntegrationError({
              message: "Tron wallet is not connected",
              operation: "tron-sign-transaction",
            });
          }
          const { session, address } = connection;
          return yield* protocol.request({
            topic: session.topic,
            chainId: mainnet,
            method: "tron_signTransaction",
            params: {
              address,
              transaction:
                session.sessionProperties.tron_method_version === "v1"
                  ? transaction
                  : { transaction },
            },
            response: SignTransactionResponse,
          });
        })
      ) satisfies Promise<SignedTronTransaction>,
    onEnded: (listener) => {
      endedListeners.add(listener);
    },
  };
};
