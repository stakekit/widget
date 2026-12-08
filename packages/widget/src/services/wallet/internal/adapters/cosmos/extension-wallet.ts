import type { SignDoc } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { Data, Effect, Option, Schema } from "effect";

import { WalletAddress } from "../../../../../domain/identity/identifiers";
import { isWalletRejection } from "../../../wallet-cancellation";
import {
  WalletIntegrationError,
  WalletNotAvailableError,
} from "../../../wallet-errors";
import { makeWalletConnectAttempts } from "../../platform/wallet-connect-attempts";
import type { RunWalletEffect } from "../../runtime/effect-runner";
import type { CosmosChain } from "./chains";
import type { KeplrChainInfo } from "./chains/keplr-chain-info";
import {
  CosmosExtensionChainRecord,
  type CosmosWallet,
  type CosmosWalletConnection,
  cosmosExtensionChainStorageKey,
} from "./cosmos-connector";
import type { CosmosChainWallet } from "./cosmos-connector-meta";
// Wallet logos from the wallets' cosmos-kit extension packages.
import keplrIcon from "./icons/keplr.png";
import leapIcon from "./icons/leap.svg";

/** A browser extension that injects a Keplr-compatible provider. */
type CosmosExtension = Readonly<{
  id: string;
  name: string;
  iconUrl: string;
  installUrl: string;
  /** The page global holding the provider. */
  global: "keplr" | "leap";
  /** The window event the extension dispatches when its account changes. */
  keystoreChangeEvent: string;
}>;

/**
 * Ids match cosmos-kit's wallet names, so connections wagmi stored before the
 * widget owned these wallets still restore.
 */
export const keplrExtension: CosmosExtension = {
  id: "keplr-extension",
  name: "Keplr",
  iconUrl: keplrIcon,
  installUrl:
    "https://chromewebstore.google.com/detail/keplr/dmkamcknogkgcdfhhbddcghachkejeap",
  global: "keplr",
  keystoreChangeEvent: "keplr_keystorechange",
};

export const leapExtension: CosmosExtension = {
  id: "leap-extension",
  name: "Leap",
  iconUrl: leapIcon,
  installUrl:
    "https://chromewebstore.google.com/detail/leap-cosmos-wallet/fcfcfllfndlomdhbehjjcoimbgofdncg",
  global: "leap",
  keystoreChangeEvent: "leap_keystorechange",
};

const Method = Schema.declare(
  (input: unknown): input is (...args: ReadonlyArray<unknown>) => unknown =>
    typeof input === "function"
);

/** The Keplr-compatible methods the widget calls; Keplr and Leap inject them. */
const KeplrProvider = Schema.Struct({
  enable: Method,
  experimentalSuggestChain: Method,
  getKey: Method,
  signDirect: Method,
});
type KeplrProvider = typeof KeplrProvider.Type;

// A type guard rather than a decode: the methods run on the provider object.
const isKeplrProvider = Schema.is(KeplrProvider);

/** `getKey`'s account, as Keplr and Leap return it. */
const Key = Schema.Struct({
  bech32Address: WalletAddress,
  pubKey: Schema.Uint8Array,
});

/** `signDirect`'s response: what the wallet signed and the base64 signature. */
const SignDirectResponse = Schema.Struct({
  signed: Schema.Struct({
    bodyBytes: Schema.Uint8Array,
    authInfoBytes: Schema.Uint8Array,
  }),
  signature: Schema.Struct({ signature: Schema.String }),
});

/**
 * Keplr's defaults for `signDirect`: the wallet may adjust the fee, keeps the
 * memo, and leaves balance checks to the chain.
 */
const signOptions = {
  preferNoSetFee: false,
  preferNoSetMemo: true,
  disableBalanceCheck: true,
};

/** A later account change, chain switch or disconnect replaced the read. */
class AccountReadSuperseded extends Data.TaggedError("AccountReadSuperseded") {}

const extensionError = (operation: string, cause: unknown) =>
  new WalletIntegrationError({
    cause,
    message: "Cosmos extension wallet request failed",
    operation,
  });

/** The provider the extension injected, read from the page on every call. */
const injectedProvider = (extension: CosmosExtension) => {
  if (typeof window === "undefined") return undefined;
  const provider = window[extension.global];
  return isKeplrProvider(provider) ? provider : undefined;
};

/**
 * The injected provider once the page has loaded. An extension may inject
 * after the widget starts, so its absence is final only when the document is
 * complete, as Keplr documents and cosmos-kit did.
 */
const loadedProvider = (extension: CosmosExtension) =>
  Effect.callback<KeplrProvider | undefined>((resume) => {
    const provider = injectedProvider(extension);
    if (
      provider ||
      typeof document === "undefined" ||
      document.readyState === "complete"
    ) {
      resume(Effect.succeed(provider));
      return;
    }
    const onReadyStateChange = () => {
      if (document.readyState !== "complete") return;
      document.removeEventListener("readystatechange", onReadyStateChange);
      resume(Effect.sync(() => injectedProvider(extension)));
    };
    document.addEventListener("readystatechange", onReadyStateChange);
    return Effect.sync(() =>
      document.removeEventListener("readystatechange", onReadyStateChange)
    );
  });

/** Calls the injected provider; fails when the extension is missing. */
const request = (
  extension: CosmosExtension,
  operation: string,
  call: (provider: KeplrProvider) => unknown
) =>
  Effect.gen(function* () {
    const provider = yield* loadedProvider(extension);
    if (!provider) {
      return yield* new WalletNotAvailableError({ walletId: extension.id });
    }
    return yield* Effect.tryPromise({
      try: async () => call(provider),
      catch: (cause) => extensionError(operation, cause),
    });
  });

const decodeResponse =
  <S extends Schema.ConstraintDecoder<unknown>>(schema: S, operation: string) =>
  (response: unknown) =>
    Schema.decodeUnknownEffect(schema)(response).pipe(
      Effect.mapError((cause) => extensionError(operation, cause))
    );

const getKey = (extension: CosmosExtension, chainId: string) =>
  request(extension, "cosmos-getKey", (provider) =>
    provider.getKey(chainId)
  ).pipe(Effect.flatMap(decodeResponse(Key, "cosmos-getKey")));

/** The connected signer reports a missing extension as a failed request. */
const asSignerError =
  (operation: string) =>
  (error: WalletIntegrationError | WalletNotAvailableError) =>
    error._tag === "WalletNotAvailableError"
      ? extensionError(operation, error)
      : error;

const makeChainWallet = (
  extension: CosmosExtension,
  chainId: string,
  address: string
): CosmosChainWallet => ({
  chainId,
  getAccount: getKey(extension, chainId).pipe(
    Effect.mapBoth({
      onFailure: asSignerError("cosmos-getKey"),
      onSuccess: (key) => ({ address: key.bech32Address, pubkey: key.pubKey }),
    })
  ),
  signDirect: (signDoc: SignDoc) =>
    request(extension, "cosmos-signDirect", (provider) =>
      provider.signDirect(chainId, address, signDoc, signOptions)
    ).pipe(
      Effect.flatMap(decodeResponse(SignDirectResponse, "cosmos-signDirect")),
      Effect.mapError(asSignerError("cosmos-signDirect"))
    ),
});

const toConnection = (
  extension: CosmosExtension,
  chainId: string,
  key: typeof Key.Type
): CosmosWalletConnection => ({
  address: key.bech32Address,
  wallet: makeChainWallet(extension, chainId, key.bech32Address),
});

/**
 * Enables `chainId` in the extension. When the extension lacks the chain,
 * suggests `chainInfo` and enables it again; a declined request fails without
 * a suggestion.
 */
const enableChain = (
  extension: CosmosExtension,
  chainId: string,
  chainInfo: KeplrChainInfo | undefined
) => {
  const enable = request(extension, "cosmos-enable", (provider) =>
    provider.enable(chainId)
  );
  return enable.pipe(
    Effect.catchIf(
      (error) =>
        chainInfo !== undefined &&
        error._tag === "WalletIntegrationError" &&
        !isWalletRejection(error),
      () =>
        request(extension, "cosmos-experimentalSuggestChain", (provider) =>
          provider.experimentalSuggestChain(chainInfo)
        ).pipe(Effect.andThen(enable))
    )
  );
};

/** A Keplr-compatible browser extension wallet (Keplr, Leap). */
export const makeExtensionWallet = (
  extension: CosmosExtension,
  {
    chainInfos,
    lifetime,
    runWalletEffect,
  }: {
    /** Chain descriptions to suggest for chains the extension lacks. */
    readonly chainInfos: Readonly<Record<string, KeplrChainInfo>>;
    /** Aborts when the Wallet Runtime closes; the wallet stops listening. */
    readonly lifetime: AbortSignal;
    readonly runWalletEffect: RunWalletEffect;
  }
): CosmosWallet => ({
  id: extension.id,
  name: extension.name,
  iconUrl: extension.iconUrl,
  availability: {
    _tag: "Injected",
    detect: Effect.sync(() => injectedProvider(extension) !== undefined),
    installUrl: extension.installUrl,
  },
  makeSession: ({ chains, connectorId, storage, onAccountChanged }) => {
    /** The chain this connector last connected on, while the widget offers it. */
    const savedChainId = Effect.promise(async () =>
      storage?.getItem(cosmosExtensionChainStorageKey)
    ).pipe(
      Effect.map((stored) =>
        Schema.decodeUnknownOption(CosmosExtensionChainRecord)(stored).pipe(
          Option.filter(
            (record) =>
              record.connectorId === connectorId &&
              chains.some((chain) => chain.chainId === record.chainId)
          ),
          Option.map((record) => record.chainId),
          Option.getOrUndefined
        )
      )
    );

    /** The latest account read; a newer read, `unwatch` or `lifetime` ends it. */
    const accountReads = makeWalletConnectAttempts(
      () => new AccountReadSuperseded()
    );
    lifetime.addEventListener(
      "abort",
      () => void runWalletEffect(accountReads.close),
      { once: true }
    );

    /** The chain whose account the session follows. */
    let watchedChainId: string | undefined;
    /** Stops following the connected chain's account. */
    let unwatch = () => {};
    /** Reads the account again whenever the user switches it in the extension. */
    const watch = (chainId: string) => {
      unwatch();
      watchedChainId = chainId;
      const onKeystoreChange = () =>
        void runWalletEffect(
          accountReads
            .run(
              getKey(extension, chainId).pipe(
                Effect.map((key) =>
                  onAccountChanged(toConnection(extension, chainId, key))
                )
              )
            )
            .pipe(
              Effect.catchTag("AccountReadSuperseded", () => Effect.void),
              Effect.catch((cause) =>
                Effect.logWarning(
                  "Cosmos extension account change failed"
                ).pipe(Effect.annotateLogs({ cause }))
              )
            )
        );
      window.addEventListener(extension.keystoreChangeEvent, onKeystoreChange, {
        signal: lifetime,
      });
      unwatch = () => {
        window.removeEventListener(
          extension.keystoreChangeEvent,
          onKeystoreChange
        );
        watchedChainId = undefined;
        unwatch = () => {};
        void runWalletEffect(accountReads.interrupt);
      };
    };

    /**
     * Follows `chainId`'s account, then reads it: an account the user
     * switched to before the listener was attached shows in the read. When
     * the read fails, follows the previous chain again.
     */
    const watchAndRead = (chainId: string) => {
      const previous = watchedChainId;
      return Effect.sync(() => watch(chainId)).pipe(
        Effect.andThen(getKey(extension, chainId)),
        Effect.map((key) => toConnection(extension, chainId, key)),
        Effect.tapError(() =>
          Effect.sync(() =>
            previous === undefined ? unwatch() : watch(previous)
          )
        )
      );
    };

    return {
      connect: (chain: CosmosChain) =>
        runWalletEffect(
          Effect.gen(function* () {
            // An account read for the previous chain must not land mid-switch.
            yield* accountReads.interrupt;
            yield* enableChain(
              extension,
              chain.chainId,
              chainInfos[chain.chainId]
            );
            const next = yield* watchAndRead(chain.chainId);
            // Saved once connected, so a failed connect keeps the last chain.
            yield* Effect.promise(async () =>
              storage?.setItem(cosmosExtensionChainStorageKey, {
                connectorId,
                chainId: chain.chainId,
              })
            );
            return next;
          })
        ),
      restore: () =>
        runWalletEffect(
          Effect.gen(function* () {
            const chainId = yield* savedChainId;
            if (chainId === undefined) {
              return yield* new WalletIntegrationError({
                message: "No Cosmos extension connection was saved",
                operation: "cosmos-reconnect",
              });
            }
            // Restoring never suggests a chain: that would prompt on page load.
            yield* enableChain(extension, chainId, undefined);
            return yield* watchAndRead(chainId);
          })
        ),
      isAuthorized: () =>
        runWalletEffect(
          savedChainId.pipe(
            Effect.flatMap((chainId) =>
              chainId === undefined
                ? Effect.succeed(false)
                : loadedProvider(extension).pipe(
                    Effect.map((provider) => provider !== undefined)
                  )
            )
          )
        ),
      disconnect: () => {
        unwatch();
        return runWalletEffect(
          Effect.promise(async () =>
            storage?.removeItem(cosmosExtensionChainStorageKey)
          )
        );
      },
    };
  },
});
