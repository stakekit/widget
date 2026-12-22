import type { SignerPayloadJSON } from "@polkadot/types/types";
import { Array as EArray, Effect, Option, Predicate, Schema } from "effect";

import { WalletIntegrationError } from "../../../wallet-errors.ts";
import { makeWalletConnectAttempts } from "../../platform/wallet-connect-attempts.ts";
import {
  caipAddresses,
  caipChainId,
  type WalletConnectProtocol,
  type WalletConnectSession,
} from "../../platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import type { SubstrateChain } from "./chains.ts";
import { isSameSubstrateAccount } from "./ss58.ts";
import type { SubstrateWallet } from "./substrate-connector-meta.ts";
import { HexString } from "./transaction.ts";

const signTransactionMethod = "polkadot_signTransaction";
const methods = [signTransactionMethod, "polkadot_signMessage"];

const SignerResult = Schema.Struct({
  id: Schema.optionalKey(Schema.Finite),
  signature: HexString,
  // Some wallets serialise the absent optional field as null.
  signedTransaction: Schema.optionalKey(Schema.NullOr(HexString)),
});

/** WalletConnect identifies a Substrate chain by its genesis hash's first 16 bytes. */
const toChainId = (genesisHash: string) =>
  caipChainId("polkadot", genesisHash.slice(2, 34));

const walletError = (operation: string, message: string) =>
  new WalletIntegrationError({ message, operation });

/**
 * A Substrate wallet over the shared WalletConnect protocol (namespace
 * `polkadot`). One instance belongs to one wagmi connector; `onAccountsChanged`
 * fires when the wallet changes the session's accounts or ends it.
 */
export const makeSubstrateWalletConnect = ({
  chains: substrateChains,
  walletConnectProtocol: protocol,
  runWalletEffect,
  onAccountsChanged,
}: {
  readonly chains: EArray.NonEmptyReadonlyArray<SubstrateChain>;
  readonly walletConnectProtocol: WalletConnectProtocol;
  readonly runWalletEffect: RunWalletEffect;
  readonly onAccountsChanged: () => void;
}): SubstrateWallet => {
  // Configured chains carry well-formed genesis hashes.
  const configured = EArray.map(substrateChains, (chain) => ({
    chain,
    chainId: Option.getOrThrow(toChainId(chain.genesisHash)),
  }));
  const chains = EArray.map(configured, ({ chainId }) => chainId);
  const state: {
    session: WalletConnectSession | undefined;
    unsubscribe: (() => void) | undefined;
  } = { session: undefined, unsubscribe: undefined };
  const attempts = makeWalletConnectAttempts(() =>
    walletError("substrate-connect", "Connection attempt was superseded")
  );

  const usable = (session: WalletConnectSession) =>
    session.methods.includes(signTransactionMethod) &&
    chains.some(
      (chainId) => caipAddresses(session.accounts, chainId).length > 0
    );

  const restoredSession = protocol
    .sessions("polkadot")
    .pipe(Effect.map((sessions) => sessions.find(usable)));

  const release = () => {
    state.unsubscribe?.();
    state.unsubscribe = undefined;
    state.session = undefined;
  };

  let released = false;
  const establish = (session: WalletConnectSession) => {
    if (released) {
      return Effect.fail(
        walletError("substrate-connect", "The Widget Instance has ended")
      );
    }
    if (!usable(session)) {
      return Effect.fail(
        walletError(
          "substrate-wallet-connect-approval",
          "Wallet approved no Substrate account that can sign transactions"
        )
      );
    }
    release();
    state.session = session;
    state.unsubscribe = protocol.subscribe(session.topic, {
      onAccounts: (accounts) => {
        state.session = { ...session, accounts };
        onAccountsChanged();
      },
      onEnded: () => {
        release();
        onAccountsChanged();
      },
    });
    return Effect.void;
  };

  return {
    connect: ({ isReconnecting }) =>
      runWalletEffect(
        attempts.run(
          restoredSession.pipe(
            Effect.filterOrElse(Predicate.isNotUndefined, () =>
              isReconnecting
                ? Effect.fail(
                    walletError(
                      "substrate-reconnect",
                      "No WalletConnect session to restore"
                    )
                  )
                : protocol.connect({
                    namespace: "polkadot",
                    chains,
                    requiredMethods: methods,
                    optionalMethods: methods,
                    events: ["accountsChanged", "chainChanged", "connect"],
                  })
            ),
            Effect.flatMap(establish)
          )
        )
      ),
    disconnect: () =>
      runWalletEffect(
        attempts.interrupt.pipe(
          Effect.andThen(() => {
            const topic = state.session?.topic;
            release();
            return topic ? protocol.disconnect(topic) : Effect.void;
          })
        )
      ),
    getAccounts: (wagmiChainId) => {
      const chainId = configured.find(
        ({ chain }) => chain.wagmiChain.id === wagmiChainId
      )?.chainId;
      return state.session && chainId
        ? caipAddresses(state.session.accounts, chainId)
        : [];
    },
    releaseListeners: () => {
      released = true;
      release();
    },
    canRestore: () =>
      runWalletEffect(restoredSession).then(Predicate.isNotUndefined),
    signPayload: (payload: SignerPayloadJSON) => {
      const session = state.session;
      if (!session) {
        return Effect.fail(
          walletError("substrate-sign", "WalletConnect session not connected")
        );
      }
      const chainId = Option.getOrUndefined(toChainId(payload.genesisHash));
      // Wallets may report the signer in another SS58 format.
      const address = chainId
        ? caipAddresses(session.accounts, chainId).find((candidate) =>
            isSameSubstrateAccount(candidate, payload.address)
          )
        : undefined;
      if (!chainId || !address) {
        return Effect.fail(
          walletError(
            "substrate-sign",
            "Signer is not an account of this WalletConnect session"
          )
        );
      }
      return protocol.request({
        topic: session.topic,
        chainId,
        method: signTransactionMethod,
        params: { address, transactionPayload: { ...payload, address } },
        response: SignerResult,
      });
    },
  };
};
