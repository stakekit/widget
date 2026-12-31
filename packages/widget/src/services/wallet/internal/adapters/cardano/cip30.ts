import { Effect, Result, Schema, Predicate } from "effect";

import { someWalletError } from "../../../wallet-cancellation.ts";
import {
  WalletIntegrationError,
  WalletNotAvailableError,
  WalletTestnetError,
} from "../../../wallet-errors.ts";
import { InjectedMethod } from "../injected-method.ts";
import { injectedOncePageLoaded } from "../page-loaded.ts";
import { asWalletRejection } from "../wallet-decline.ts";
import { isTestnetAddress, toBech32Address } from "./address.ts";
import { addVkeyWitnesses } from "./transaction-witnesses.ts";

/** A CIP-30 wallet's entry in `window.cardano`. */
const Cip30Provider = Schema.Struct({
  name: Schema.String,
  icon: Schema.String,
  apiVersion: Schema.String,
  enable: InjectedMethod,
  isEnabled: InjectedMethod,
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
  return Predicate.isObjectOrArray(cardano) ? cardano : undefined;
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
 * A CIP-30 error: a plain object, not an `Error`, in most wallets; `info` is
 * free text that differs between wallets.
 */
const Cip30Error = Schema.Struct({
  code: Schema.Finite,
  info: Schema.optional(Schema.String),
});

const isCip30Error = Schema.is(Cip30Error);

const errorMessage = (cause: unknown) => {
  if (isCip30Error(cause)) return cause.info ?? `CIP-30 error ${cause.code}`;
  return cause instanceof Error ? cause.message : String(cause);
};

/** `APIError.Refused` (-3) and `TxSignError.UserDeclined` (2). */
const asCardanoRejection = asWalletRejection(
  ({ code }) => code === -3 || code === 2
);

/**
 * `APIError.AccountChange` (-4): the user switched account in the wallet, and
 * the API it gave out before no longer works; enabling it again gives the new
 * account's.
 */
export const isCardanoAccountChange = (cause: unknown) =>
  someWalletError(cause, ({ code }) => code === -4);

const walletError = (operation: string) => (cause: unknown) =>
  new WalletIntegrationError({
    cause: asCardanoRejection(cause),
    message: errorMessage(cause),
    operation,
  });

/**
 * Whether the wallet still allows the page, so enabling it asks nothing. Lace
 * cannot say: its `isEnabled` is false until the page has enabled it, although
 * `enable` then asks an allowed page nothing.
 */
export const isCardanoWalletEnabled = (id: string) =>
  Effect.gen(function* () {
    const provider = yield* injectedOncePageLoaded(() => injectedProvider(id));
    if (!provider) return false;
    if (id === "lace") return true;
    const enabled: unknown = yield* Effect.tryPromise({
      try: async () => provider.isEnabled(),
      catch: walletError("cardano-is-enabled"),
    });
    return enabled === true;
  });

/** Asks the wallet to connect the page; fails when it is not injected. */
const enableCardanoWallet = (id: string) =>
  Effect.gen(function* () {
    const provider = yield* injectedOncePageLoaded(() => injectedProvider(id));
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

/** Enables the wallet and reads its account; refuses one on a test network. */
export const connectCardanoWallet = (id: string) =>
  Effect.gen(function* () {
    const api = yield* enableCardanoWallet(id);
    const address = yield* usedAddress(api);
    if (isTestnetAddress(address)) {
      return yield* new WalletTestnetError({ walletId: id });
    }
    return { api, address };
  });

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
