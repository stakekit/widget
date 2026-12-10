import { Effect, Result, Schema } from "effect";

import {
  WalletIntegrationError,
  WalletNotAvailableError,
} from "../../../wallet-errors.ts";
import { InjectedMethod } from "../injected-method.ts";
import { toBech32Address } from "./address.ts";
import { addVkeyWitnesses } from "./transaction-witnesses.ts";

/** A CIP-30 wallet's entry in `window.cardano`. */
const Cip30Provider = Schema.Struct({
  name: Schema.String,
  icon: Schema.String,
  apiVersion: Schema.String,
  enable: InjectedMethod,
});
type Cip30Provider = typeof Cip30Provider.Type;

// Type guards rather than decodes: the methods run on the provider objects.
const isCip30Provider = Schema.is(Cip30Provider);

/** The CIP-30 API methods the widget calls on an enabled wallet. */
const Cip30Api = Schema.Struct({
  getUsedAddresses: InjectedMethod,
  signTx: InjectedMethod,
});
export type Cip30Api = typeof Cip30Api.Type;

const isCip30Api = Schema.is(Cip30Api);

const UsedAddresses = Schema.Array(Schema.String);

/** `signTx`'s transaction witness set, CBOR hex; `""` when nothing was signed. */
const WitnessSet = Schema.String;

export type InjectedCardanoWallet = Readonly<{
  id: string;
  name: string;
  icon: string;
}>;

/** `window.cardano`, where CIP-30 wallets inject themselves, if present. */
const injectedCardano = (): object | undefined => {
  if (typeof window === "undefined") return undefined;
  const cardano = window.cardano;
  return typeof cardano === "object" && cardano !== null ? cardano : undefined;
};

const injectedProvider = (id: string): Cip30Provider | undefined => {
  const cardano = injectedCardano();
  if (!cardano) return undefined;
  try {
    const provider: unknown = Reflect.get(cardano, id);
    return isCip30Provider(provider) ? provider : undefined;
  } catch {
    // An extension's getter may throw; such an entry is not a usable wallet.
    return undefined;
  }
};

/**
 * The CIP-30 wallets in `window.cardano`, keyed by their property there. NuFi
 * injects MetaMask's Cardano snap as `nufiSnap`, so it is listed as MetaMask.
 */
export const injectedCardanoWallets =
  (): ReadonlyArray<InjectedCardanoWallet> => {
    const cardano = injectedCardano();
    if (!cardano) return [];
    return Object.keys(cardano).flatMap((id) => {
      const provider = injectedProvider(id);
      if (!provider) return [];
      return [
        {
          id,
          name: id === "nufiSnap" ? "MetaMask" : provider.name,
          icon: provider.icon,
        },
      ];
    });
  };

export const isCardanoWalletInjected = (id: string) =>
  injectedProvider(id) !== undefined;

/**
 * A CIP-30 error: a plain object, not an `Error`, in most wallets. Code -3
 * (`APIError.Refused`) and 2 (`TxSignError.UserDeclined`) mean the user
 * declined; `info` is free text that differs between wallets.
 */
const Cip30Error = Schema.Struct({
  code: Schema.Finite,
  info: Schema.optional(Schema.String),
});

const isCip30Error = Schema.is(Cip30Error);

const errorMessage = (cause: unknown) => {
  if (isCip30Error(cause)) {
    const info = cause.info ?? `CIP-30 error ${cause.code}`;
    // Worded as a rejection so the widget reports the user's cancellation.
    return cause.code === -3 || cause.code === 2
      ? `User rejected the request: ${info}`
      : info;
  }
  return cause instanceof Error ? cause.message : String(cause);
};

const walletError = (operation: string) => (cause: unknown) =>
  new WalletIntegrationError({
    cause,
    message: errorMessage(cause),
    operation,
  });

/** Asks the wallet to connect the page; fails when it is not injected. */
export const enableCardanoWallet = (id: string) =>
  Effect.gen(function* () {
    const provider = injectedProvider(id);
    if (!provider) return yield* new WalletNotAvailableError({ walletId: id });
    const api: unknown = yield* Effect.tryPromise({
      try: async () => provider.enable(),
      catch: walletError("cardano-enable"),
    });
    if (!isCip30Api(api)) {
      return yield* walletError("cardano-enable")(
        "The wallet returned no CIP-30 API"
      );
    }
    return api;
  });

/** The wallet's first used address, bech32 encoded. */
export const usedAddress = (api: Cip30Api) =>
  Effect.tryPromise({
    try: async () => api.getUsedAddresses(),
    catch: walletError("cardano-get-used-addresses"),
  }).pipe(
    Effect.flatMap((addresses) =>
      Schema.decodeUnknownEffect(UsedAddresses)(addresses).pipe(
        Effect.flatMap(([address]) =>
          Effect.fromResult(
            address === undefined
              ? Result.fail("No used addresses found")
              : toBech32Address(address)
          )
        ),
        Effect.mapError(walletError("cardano-get-used-addresses"))
      )
    )
  );

/**
 * Signs the transaction (CBOR hex) and returns it with the wallet's key
 * witnesses added. Unchanged when the wallet signed nothing.
 */
export const signCardanoTransaction = (api: Cip30Api, tx: string) =>
  Effect.tryPromise({
    try: async () => api.signTx(tx, false),
    catch: walletError("cardano-sign-transaction"),
  }).pipe(
    Effect.flatMap((witnessSet) =>
      Schema.decodeUnknownEffect(WitnessSet)(witnessSet).pipe(
        Effect.flatMap((decoded) =>
          decoded === ""
            ? Effect.succeed(tx)
            : Effect.fromResult(addVkeyWitnesses(tx, decoded))
        ),
        Effect.mapError(walletError("cardano-sign-transaction"))
      )
    )
  );
