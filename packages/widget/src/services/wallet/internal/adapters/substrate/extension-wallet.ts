import type { SignerPayloadJSON } from "@polkadot/types/types";
import { Effect, Option, Predicate, Schema, Semaphore } from "effect";

import { WalletAddress } from "../../../../../domain/identity/identifiers.ts";
import type { WalletAvailability } from "../../../wallet-descriptors.ts";
import {
  WalletIntegrationError,
  WalletNotAvailableError,
} from "../../../wallet-errors.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import { InjectedMethod } from "../injected-method.ts";
import { injectedOncePageLoaded } from "../page-loaded.ts";
import { asWalletRejection, isWordedDecline } from "../wallet-decline.ts";
// Wallet logos from LunoKit, which the widget used for these wallets before.
import subwalletIcon from "./icons/subwallet.svg";
import talismanIcon from "./icons/talisman.svg";
import {
  substrateSigningError,
  type SubstrateWallet,
} from "./substrate-connector-meta.ts";
import { HexString } from "./transaction.ts";

/** A browser extension that injects a polkadot{.js}-compatible provider. */
export type SubstrateExtension = Readonly<{
  id: string;
  name: string;
  iconUrl: string;
  installUrl: string;
  /** The extension's key in `window.injectedWeb3`. */
  injectedKey: string;
}>;

/** Ids are LunoKit's connector ids, which hosts' wallet settings use. */
export const talismanExtension: SubstrateExtension = {
  id: "talisman",
  name: "Talisman",
  iconUrl: talismanIcon,
  installUrl:
    "https://chromewebstore.google.com/detail/talisman-wallet/fijngjgcjhjmmpcmkeiomlglpeiijkld",
  injectedKey: "talisman",
};

export const subwalletExtension: SubstrateExtension = {
  id: "subwallet-js",
  name: "SubWallet",
  iconUrl: subwalletIcon,
  installUrl:
    "https://chromewebstore.google.com/detail/subwallet-polkadot-wallet/onhogfjeacnfoofkfgppdlbmlmnplgbn",
  injectedKey: "subwallet-js",
};

/** What the extension registers in `window.injectedWeb3`. */
const InjectedExtension = Schema.Struct({ enable: InjectedMethod });

/** What `enable` resolves to: the extension's accounts and signer. */
const Injected = Schema.Struct({
  accounts: Schema.Struct({ get: InjectedMethod, subscribe: InjectedMethod }),
  signer: Schema.Struct({ signPayload: Schema.optionalKey(InjectedMethod) }),
});
type Injected = typeof Injected.Type;

// Type guards rather than decodes: the methods run on the injected objects.
const isMethod = Schema.is(InjectedMethod);
const isInjectedExtension = Schema.is(InjectedExtension);
const isInjected = Schema.is(Injected);

const InjectedAccounts = Schema.Array(
  Schema.Struct({ address: WalletAddress })
);

const SignerResult = Schema.Struct({
  signature: HexString,
  // Absent or null: the extrinsic is encoded locally from `signature`.
  signedTransaction: Schema.optionalKey(
    Schema.NullOr(Schema.Union([HexString, Schema.Uint8Array]))
  ),
});

/**
 * How the extensions word a decline beside the shared wording: polkadot{.js}'s
 * own messages, which Talisman is built on, and SubWallet's, translated in its interface.
 */
const declineMessages: ReadonlySet<unknown> = new Set([
  "Cancelled",
  "Rejected",
  "Rejected by user",
  "ユーザーによる拒否された",
  "Пользователь отклонил запрос.",
]);
const asSubstrateRejection = asWalletRejection(
  (error) => isWordedDecline(error) || declineMessages.has(error.message)
);

const extensionError = (operation: string, cause: unknown) =>
  new WalletIntegrationError({
    cause: asSubstrateRejection(cause),
    message: "Substrate extension wallet request failed",
    operation,
  });

/** The extension's entry in `window.injectedWeb3`, read on every call. */
const injectedEntry = (extension: SubstrateExtension): unknown => {
  if (typeof window === "undefined" || !("injectedWeb3" in window)) {
    return undefined;
  }
  const injectedWeb3 = window.injectedWeb3;
  return Predicate.hasProperty(injectedWeb3, extension.injectedKey)
    ? injectedWeb3[extension.injectedKey]
    : undefined;
};

export const extensionAvailability = (
  extension: SubstrateExtension
): WalletAvailability => ({
  _tag: "Injected",
  detect: Effect.sync(() => injectedEntry(extension) !== undefined),
  installUrl: extension.installUrl,
});

const decodeAccounts = (accounts: unknown) =>
  Schema.decodeUnknownEffect(InjectedAccounts)(accounts).pipe(
    Effect.mapBoth({
      onFailure: (cause) => extensionError("substrate-accounts", cause),
      onSuccess: (decoded) => decoded.map((account) => account.address),
    })
  );

/** Enables the extension and reads the accounts it shares with the page. */
const enable = (extension: SubstrateExtension, appName: string) =>
  Effect.gen(function* () {
    const entry = yield* injectedOncePageLoaded(() => injectedEntry(extension));
    if (entry === undefined) {
      return yield* new WalletNotAvailableError({ walletId: extension.id });
    }
    if (!isInjectedExtension(entry)) {
      return yield* extensionError("substrate-enable", entry);
    }
    const injected = yield* Effect.tryPromise({
      try: async () => entry.enable(appName),
      catch: (cause) => extensionError("substrate-enable", cause),
    });
    if (!isInjected(injected)) {
      return yield* new WalletIntegrationError({
        message: `${extension.name} returned no signer`,
        operation: "substrate-enable",
      });
    }
    const accounts = yield* Effect.tryPromise({
      try: async () => injected.accounts.get(),
      catch: (cause) => extensionError("substrate-accounts", cause),
    }).pipe(Effect.flatMap(decodeAccounts));
    if (accounts.length === 0) {
      return yield* new WalletIntegrationError({
        message: `No accounts found in ${extension.name}. Make sure accounts are visible and access is granted.`,
        operation: "substrate-connect",
      });
    }
    return { injected, accounts };
  });

/**
 * A polkadot{.js}-compatible browser extension wallet (Talisman, SubWallet).
 * The extension's accounts are not chain-specific.
 */
export const makeExtensionWallet = (
  extension: SubstrateExtension,
  {
    onAccountsChanged,
    runWalletEffect,
  }: {
    /** The user changed the accounts the extension shares. */
    readonly onAccountsChanged: () => void;
    readonly runWalletEffect: RunWalletEffect;
  }
): SubstrateWallet => {
  const state: {
    connection:
      | {
          readonly injected: Injected;
          accounts: ReadonlyArray<string>;
          unsubscribe: () => void;
        }
      | undefined;
  } = { connection: undefined };

  const release = () => {
    state.connection?.unsubscribe();
    state.connection = undefined;
  };

  /** Keeps the account list current as the user changes it in the extension. */
  const subscribe = (injected: Injected) =>
    Effect.try({
      try: () => {
        const unsubscribe = injected.accounts.subscribe((accounts: unknown) => {
          const connection = state.connection;
          const decoded =
            Schema.decodeUnknownOption(InjectedAccounts)(accounts);
          if (!connection || Option.isNone(decoded)) return;
          connection.accounts = decoded.value.map((account) => account.address);
          // Without an account the site is no longer authorized: the next
          // connect asks the extension again.
          if (connection.accounts.length === 0) release();
          onAccountsChanged();
        });
        return isMethod(unsubscribe) ? () => void unsubscribe() : () => {};
      },
      catch: (cause) => extensionError("substrate-accounts-subscribe", cause),
    }).pipe(
      // Without a subscription the accounts read on connect stay in use.
      Effect.catch((cause) =>
        Effect.logWarning(
          "Substrate extension account subscription failed"
        ).pipe(
          Effect.annotateLogs({ cause }),
          Effect.as(() => {})
        )
      )
    );

  let released = false;
  // One connect or disconnect at a time: a second connect then finds the
  // first's connection, and a disconnect waits for a pending enable to end.
  const permit = Semaphore.makeUnsafe(1);

  return {
    connect: () =>
      runWalletEffect(
        permit.withPermit(
          Effect.gen(function* () {
            if (state.connection) return;
            // LunoKit announced the wallet's own name to the extension.
            const { injected, accounts } = yield* enable(
              extension,
              extension.name
            );
            if (released) {
              return yield* new WalletIntegrationError({
                message: "The Widget Instance has ended",
                operation: "substrate-connect",
              });
            }
            const connection = { injected, accounts, unsubscribe: () => {} };
            state.connection = connection;
            connection.unsubscribe = yield* subscribe(injected);
            // The first report may already have released the connection.
            if (state.connection !== connection) connection.unsubscribe();
          })
        )
      ),
    disconnect: () => runWalletEffect(permit.withPermit(Effect.sync(release))),
    getAccounts: () => state.connection?.accounts ?? [],
    releaseListeners: () => {
      released = true;
      release();
    },
    canRestore: async () => true,
    signPayload: (payload: SignerPayloadJSON) => {
      const signer = state.connection?.injected.signer;
      if (!signer?.signPayload) {
        return Effect.fail(
          new WalletIntegrationError({
            message: "signer missing",
            operation: "substrate-sign",
          })
        );
      }
      return Effect.tryPromise({
        try: async () => signer.signPayload?.(payload),
        catch: (cause) => substrateSigningError(asSubstrateRejection(cause)),
      }).pipe(
        Effect.flatMap((result) =>
          Schema.decodeUnknownEffect(SignerResult)(result).pipe(
            Effect.mapError(substrateSigningError)
          )
        )
      );
    },
  };
};
