import {
  createDefaultAddressSelector,
  createDefaultAuthorizationResultCache,
  createDefaultWalletNotFoundHandler,
  SolanaMobileWalletAdapter,
} from "@solana-mobile/wallet-adapter-mobile";
import type { Adapter } from "@solana/wallet-adapter-base";
import type {
  Cluster,
  Connection,
  SendOptions,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import { Duration, Effect } from "effect";
import { UserRejectedRequestError } from "viem";

import { someWalletError } from "../../wallet-cancellation.ts";
import {
  WalletIntegrationError,
  WalletOutcomeUnknownError,
} from "../../wallet-errors.ts";
import type { RunWalletEffect } from "./effect-runner.ts";

/** What the SDK covers the page with while its app has a request. */
const overlayTag = "mobile-wallet-adapter-loading-spinner";

/** Ends once the overlay shown next is removed. */
const overlayRemoved = Effect.callback<void>((resume) => {
  let overlay: Node | undefined;
  const observer = new MutationObserver((changes) => {
    for (const { addedNodes, removedNodes } of changes) {
      overlay ??= Array.from(addedNodes).find(
        (node) => "localName" in node && node.localName === overlayTag
      );
      if (overlay && Array.from(removedNodes).includes(overlay)) {
        // The cleanup below runs only on interruption.
        observer.disconnect();
        resume(Effect.void);
      }
    }
  });
  observer.observe(document.body, { childList: true });
  return Effect.sync(() => observer.disconnect());
});

/**
 * Whether the session ended while the app had a request. One that ended before
 * the app joined has the same code, and asked for nothing.
 */
const isSessionDropped = (cause: unknown) =>
  someWalletError(
    cause,
    ({ code, message, name }) =>
      name === "SolanaMobileWalletAdapterError" &&
      code === "ERROR_SESSION_CLOSED" &&
      message !== undefined &&
      message.includes("before a response was received")
  );

type AdapterOptions = Omit<
  ConstructorParameters<typeof SolanaMobileWalletAdapter>[0],
  "chain"
> & { readonly cluster: Cluster };

class DismissibleMobileWalletAdapter extends SolanaMobileWalletAdapter {
  private readonly runWalletEffect: RunWalletEffect;
  private readonly authorizations: AdapterOptions["authorizationResultCache"];

  constructor(runWalletEffect: RunWalletEffect, options: AdapterOptions) {
    super(options);
    this.runWalletEffect = runWalletEffect;
    this.authorizations = options.authorizationResultCache;
  }

  /**
   * Settles as `answer` does, or fails as `onDismissed` once the user closed
   * the SDK's overlay. That drops the session with the app, but the SDK leaves
   * a request the app already has pending for good. It reports nothing; a
   * request that ends by itself removes the overlay too, and settles right
   * after.
   */
  private untilDismissed<A, E>(
    answer: Promise<A>,
    onDismissed: Effect.Effect<never, E>
  ): Promise<A> {
    return this.runWalletEffect(
      overlayRemoved.pipe(
        Effect.andThen(Effect.sleep(Duration.zero)),
        Effect.andThen(onDismissed),
        Effect.raceFirst(Effect.promise(() => Promise.allSettled([answer])))
      )
    ).then(() => answer);
  }

  override connect() {
    return this.untilDismissed(
      super.connect(),
      // The SDK would take the abandoned connect for one under way.
      Effect.promise(() => super.disconnect()).pipe(
        Effect.andThen(
          Effect.fail(
            new UserRejectedRequestError(
              new Error("The Mobile Wallet Adapter was dismissed")
            )
          )
        )
      )
    );
  }

  override sendTransaction<T extends Transaction | VersionedTransaction>(
    transaction: T,
    connection: Connection,
    options?: SendOptions
  ) {
    const dismissed = new WalletIntegrationError({
      message: "The Mobile Wallet Adapter was dismissed",
      operation: "solana-send-transaction",
    });
    return this.untilDismissed(
      super.sendTransaction(transaction, connection, options),
      Effect.fail(dismissed)
    ).catch((cause: unknown) => {
      if (cause !== dismissed && !isSessionDropped(cause)) throw cause;
      // The app had the request, and can have sent it unless it only signs.
      return this.authorizations.get().then((authorization) => {
        const onlySigns =
          authorization !== undefined &&
          "capabilities" in authorization &&
          !authorization.capabilities.supports_sign_and_send_transactions;
        throw onlySigns ? cause : new WalletOutcomeUnknownError({ cause });
      });
    });
  }
}

/**
 * The Mobile Wallet Adapter. A wallet that refuses the cached authorization
 * makes the SDK forget it and leave the request pending for good; its adapter
 * keeps the account and reports nothing. Clearing the cache is the one sign of
 * it, reported here as the adapter's `disconnect`.
 */
export const makeSolanaMobileAdapter = ({
  appIdentityUri,
  cluster,
  runWalletEffect,
}: {
  readonly appIdentityUri: string | undefined;
  readonly cluster: Cluster;
  readonly runWalletEffect: RunWalletEffect;
}): Adapter => {
  const cache = createDefaultAuthorizationResultCache();
  const adapter: SolanaMobileWalletAdapter = new DismissibleMobileWalletAdapter(
    runWalletEffect,
    {
      addressSelector: createDefaultAddressSelector(),
      appIdentity: appIdentityUri === undefined ? {} : { uri: appIdentityUri },
      authorizationResultCache: {
        ...cache,
        clear: () =>
          cache.clear().then(() => {
            // The adapter's own `disconnect` drops the account and reports itself.
            if (adapter.publicKey && !adapter.connected)
              adapter.emit("disconnect");
          }),
      },
      cluster,
      onWalletNotFound: createDefaultWalletNotFoundHandler(),
    }
  );
  return adapter;
};
