import { Data, Effect, Result, Schema } from "effect";

import {
  ExternalRequestId,
  TransactionHash,
  WalletSignature,
} from "../../domain/identity/identifiers.ts";
import type {
  SKBorrowTx,
  SKRawTx,
  SKTx,
  SKWallet,
  SKZamaPermitMeta,
} from "../../domain/wallet/contract.ts";
import {
  walletNetworkOf,
  type WalletRoutingId,
} from "../../domain/wallet/network.ts";
import type {
  ExternalProviderSnapshot,
  RawExternalProviderSnapshot,
} from "../config/external-provider-snapshot.ts";
import type { Eip712TypedData } from "./wallet-commands.ts";
import { WalletOutcomeUnknownError } from "./wallet-errors.ts";
import type {
  BorrowTransactionMeta,
  WalletExternalRequestResult,
  YieldTransactionMeta,
} from "./wallet-transactions.ts";

export class ExternalProviderError extends Data.TaggedError(
  "ExternalProviderError"
)<{
  readonly cause?: unknown;
  readonly customMessage: string | null;
  readonly message: string;
}> {}

/** The host reported that the user declined the request in the wallet. */
export class ExternalProviderCancelled extends Data.TaggedError(
  "ExternalProviderCancelled"
) {}

/** The host can never sign the request; `customMessage` is its own words. */
class ExternalProviderUnsupported extends Data.TaggedError(
  "ExternalProviderUnsupported"
)<{
  readonly customMessage: string | null;
}> {}

/** Why a host call gave no hash or signature. */
export type ExternalProviderFailure =
  | ExternalProviderCancelled
  | ExternalProviderError
  | ExternalProviderUnsupported;

export type CurrentRef<A> = {
  readonly current: A;
};

/** A host call: its broadcast hash or signature, or why it failed. */
type HostOutcome<A> = Effect.Effect<
  A,
  ExternalProviderError | ExternalProviderCancelled
>;

/** A host call that sends, and may have sent without a usable answer. */
type HostSendOutcome<A> = Effect.Effect<
  A,
  ExternalProviderError | ExternalProviderCancelled | WalletOutcomeUnknownError
>;
/** What a `generic` provider does and a Raw External Provider never does. */
const unavailable = (capability: string) =>
  new ExternalProviderError({
    customMessage: null,
    message: `${capability} capability is unavailable`,
  });

export class ExternalProvider {
  constructor(private variantProvider: CurrentRef<ExternalProviderSnapshot>) {}

  /**
   * Sends a transaction through the live host wallet. With `externalRequest`,
   * for a transaction Yield records, a wallet that implements
   * `getTransactionStatus` may accept it as an External Transaction Request:
   * the host then sees `txMeta.externalRequest: true`. Otherwise the host
   * sees `txMeta` unchanged and a `pending` result is invalid: the host may
   * still send the transaction, so its outcome is unknown.
   */
  sendTransaction(
    tx: SKTx,
    txMeta: YieldTransactionMeta,
    options?: { readonly externalRequest?: boolean }
  ): HostSendOutcome<TransactionHash | WalletExternalRequestResult> {
    return Effect.suspend(() => {
      const host = this.variantProvider.current;
      if (host.type === "raw") {
        return Effect.fail(unavailable("Decoded transaction"));
      }
      const { provider } = host;
      if (
        options?.externalRequest === true &&
        hasTransactionStatusLookup(provider)
      ) {
        return callHost(
          () =>
            provider.sendTransaction(tx, { ...txMeta, externalRequest: true }),
          ExternalRequestTransactionOutcome,
          invalidSendResult
        ).pipe(
          Effect.flatMap(
            (
              result
            ): HostOutcome<TransactionHash | WalletExternalRequestResult> =>
              result.type === "pending"
                ? Effect.succeed({ externalId: result.externalId })
                : toTransactionHash("yield")(result)
          )
        );
      }

      return callHost(
        () => provider.sendTransaction(tx, txMeta),
        TransactionOutcome,
        invalidSendResult
      ).pipe(Effect.flatMap(toTransactionHash("yield")));
    });
  }

  /** Whether the host takes Unsigned Payloads instead of an `SKTx`. */
  takesUnsignedPayloads(): boolean {
    return this.variantProvider.current.type === "raw";
  }

  /**
   * Hands an Unsigned Payload to the live Raw External Provider. The host may
   * have broadcast it whenever it does not say otherwise: a rejected promise
   * and a result of another shape are an unknown outcome, never a failure to
   * retry, unless the result is an `error` without a hash.
   */
  sendUnsignedPayload(
    tx: SKRawTx,
    txMeta: YieldTransactionMeta
  ): Effect.Effect<
    TransactionHash,
    ExternalProviderFailure | WalletOutcomeUnknownError
  > {
    return Effect.suspend(() => {
      const host = this.variantProvider.current;
      if (host.type !== "raw") {
        return Effect.fail(unavailable("Unsigned payload"));
      }
      const outcomeUnknown = (cause: unknown) =>
        new WalletOutcomeUnknownError({ cause });
      return Effect.tryPromise({
        try: () => host.provider.sendTransaction(tx, txMeta),
        catch: outcomeUnknown,
      }).pipe(
        Effect.flatMap((result) =>
          Schema.decodeUnknownEffect(RawTransactionOutcome)(result).pipe(
            Effect.mapError((cause) => invalidSendResult(cause, result))
          )
        ),
        Effect.flatMap(
          (
            result
          ): Effect.Effect<
            TransactionHash,
            ExternalProviderFailure | WalletOutcomeUnknownError
          > => {
            switch (result.type) {
              case "unknown":
                return Effect.fail(
                  new WalletOutcomeUnknownError({
                    cause: "The host could not say",
                  })
                );
              case "unsupported":
                return Effect.fail(
                  new ExternalProviderUnsupported({
                    customMessage: result.message || null,
                  })
                );
              default:
                return toTransactionHash("yield")(result);
            }
          }
        )
      );
    });
  }

  /** Asks the live Raw External Provider to let the user choose an account. */
  connect(): Effect.Effect<void, ExternalProviderError> {
    return Effect.tryPromise({
      try: () => {
        const host = this.variantProvider.current;
        return (
          (host.type === "raw" ? host.provider.connect?.() : undefined) ??
          Promise.resolve()
        );
      },
      catch: toExternalProviderError,
    });
  }

  /**
   * The live host wallet's status of an External Transaction Request. A
   * rejection or an invalid answer is an error, never an outcome.
   */
  getTransactionStatus(
    externalId: string
  ): Effect.Effect<
    typeof ExternalTransactionStatus.Type,
    ExternalProviderError
  > {
    return Effect.suspend(() => {
      const host = this.variantProvider.current;
      if (!canTrackExternalRequests(host)) {
        return Effect.fail(unavailable("Transaction status"));
      }

      const { provider } = host;
      return Effect.tryPromise({
        try: () => provider.getTransactionStatus(externalId),
        catch: toExternalProviderError,
      }).pipe(Effect.flatMap(decodeExternalTransactionStatus));
    });
  }

  sendBorrowTransaction(
    tx: SKBorrowTx,
    txMeta: BorrowTransactionMeta
  ): HostSendOutcome<TransactionHash> {
    return Effect.suspend(() => {
      const config = this.variantProvider.current;
      if (!config.borrow) {
        return Effect.fail(unavailable("Borrow transaction"));
      }

      return callHost(
        () => config.provider.sendBorrowTransaction(tx, txMeta),
        TransactionOutcome,
        invalidSendResult
      ).pipe(Effect.flatMap(toTransactionHash("borrow")));
    });
  }

  /** Switches the live host wallet: a raw one is told the network's name. */
  switchChain({ chainId }: { chainId: WalletRoutingId }) {
    return Effect.tryPromise({
      try: () => {
        const host = this.variantProvider.current;
        if (host.type === "raw") {
          const network = walletNetworkOf(chainId);
          if (network === undefined) throw new Error("Network not found");
          return host.provider.switchNetwork(network);
        }
        if (typeof chainId !== "number") throw new Error("Chain not found");
        return host.provider.switchChain(chainId);
      },
      catch: (cause) =>
        new ExternalProviderError({
          cause,
          customMessage: null,
          message: "Failed to switch chain",
        }),
    });
  }

  signMessage(
    messageHash: string
  ): Effect.Effect<WalletSignature, ExternalProviderFailure> {
    return Effect.suspend(
      (): Effect.Effect<WalletSignature, ExternalProviderFailure> => {
        const { provider } = this.variantProvider.current;
        if (provider.signMessage === undefined) {
          return Effect.fail(
            new ExternalProviderUnsupported({ customMessage: null })
          );
        }
        return callHost(
          () => provider.signMessage?.(messageHash) ?? Promise.resolve(),
          SignatureOutcome,
          invalidResult
        ).pipe(Effect.flatMap(toSignature));
      }
    );
  }

  signTypedData(
    typedData: Eip712TypedData,
    txMeta: BorrowTransactionMeta
  ): HostOutcome<WalletSignature> {
    return Effect.suspend(() => {
      const config = this.variantProvider.current;
      if (!config.borrow) {
        return Effect.fail(unavailable("Borrow typed-data signing"));
      }

      return callHost(
        () => config.provider.signTypedData(typedData, txMeta),
        SignatureOutcome,
        invalidResult
      ).pipe(Effect.flatMap(toSignature));
    });
  }

  canSignZamaPermit(): boolean {
    return hasZamaPermitSigner(this.variantProvider.current);
  }

  signZamaPermit(
    typedData: Eip712TypedData,
    meta: SKZamaPermitMeta
  ): HostOutcome<WalletSignature> {
    return Effect.suspend(() => {
      const host = this.variantProvider.current;
      if (!hasZamaPermitSigner(host)) {
        return Effect.fail(unavailable("Zama permit signing"));
      }

      return callHost(
        () => host.provider.signZamaPermit(typedData, meta),
        SignatureOutcome,
        invalidResult
      ).pipe(Effect.flatMap(toSignature));
    });
  }
}

const hasTransactionStatusLookup = <
  P extends Pick<SKWallet, "getTransactionStatus">,
>(
  provider: P
): provider is P & Required<Pick<SKWallet, "getTransactionStatus">> =>
  typeof provider.getTransactionStatus === "function";

/** A host whose wallet takes an `SKTx`, as opposed to an Unsigned Payload. */
type GenericSnapshot = Exclude<
  ExternalProviderSnapshot,
  RawExternalProviderSnapshot
>;

/**
 * Whether the host wallet, as configured now, can follow External
 * Transaction Requests (`getTransactionStatus`): the one gate for the
 * reconciliation, the Layouts' banner and the Steps notice. A Raw External
 * Provider never can.
 */
export const canTrackExternalRequests = (
  host: ExternalProviderSnapshot | undefined
): host is GenericSnapshot & {
  readonly provider: Required<Pick<SKWallet, "getTransactionStatus">>;
} => host?.type === "generic" && hasTransactionStatusLookup(host.provider);

const hasZamaPermitSigner = (
  host: ExternalProviderSnapshot
): host is GenericSnapshot & {
  readonly provider: Required<Pick<SKWallet, "signZamaPermit">>;
} =>
  host.type === "generic" && typeof host.provider.signZamaPermit === "function";

const HostCancelled = Schema.Struct({ type: Schema.Literal("cancelled") });

/** A failed signature request: nothing was signed or broadcast. */
const SignatureError = Schema.Struct({
  type: Schema.Literal("error"),
  error: Schema.String,
});

/**
 * A failed transaction request. `txHash` reports one broadcast before the
 * failure; hosts may spell its absence as `undefined`.
 */
const TransactionError = Schema.Struct({
  ...SignatureError.fields,
  txHash: Schema.optional(TransactionHash),
});

const TransactionSuccess = Schema.Struct({
  type: Schema.Literal("success"),
  txHash: TransactionHash,
});

const SignatureSuccess = Schema.Struct({
  type: Schema.Literal("success"),
  signature: WalletSignature,
});

const TransactionOutcome = Schema.Union([
  TransactionSuccess,
  HostCancelled,
  TransactionError,
]);

const RawTransactionOutcome = Schema.Union([
  ...TransactionOutcome.members,
  Schema.Struct({
    type: Schema.Literal("unsupported"),
    message: Schema.optional(Schema.String),
  }),
  Schema.Struct({ type: Schema.Literal("unknown") }),
]);

const ExternalRequestTransactionOutcome = Schema.Union([
  ...TransactionOutcome.members,
  Schema.Struct({
    type: Schema.Literal("pending"),
    externalId: ExternalRequestId,
  }),
]);

const ApprovalCount = Schema.Finite.check(
  Schema.isInt(),
  Schema.isGreaterThanOrEqualTo(0)
);

/** A link the Widget can show the user: http(s) only. */
const RequestUrl = Schema.String.check(
  Schema.makeFilter((value) => {
    const isHttp = Result.try(() => new URL(value)).pipe(
      Result.match({
        onFailure: () => false,
        onSuccess: (url) =>
          url.protocol === "https:" || url.protocol === "http:",
      })
    );
    return isHttp ? true : "expected an http(s) URL";
  })
);

/** Hosts may spell absent approval counts or an absent link as `undefined`. */
const ExternalTransactionStatus = Schema.Union([
  Schema.Struct({
    status: Schema.Literals(["pending", "approved"]),
    approvals: Schema.optional(
      Schema.Struct({
        received: ApprovalCount,
        required: ApprovalCount.check(Schema.isGreaterThanOrEqualTo(1)),
      })
    ),
    url: Schema.optional(RequestUrl),
  }),
  Schema.Struct({
    status: Schema.Literal("broadcast"),
    txHash: TransactionHash,
  }),
  Schema.Struct({
    status: Schema.Literals([
      "rejected",
      "cancelled",
      "failed",
      "expired",
      "not_found",
    ]),
  }),
]);

/**
 * A host's `getTransactionStatus` answer, validated: approval counts are
 * whole numbers with at least one required, `url` is http(s) and a
 * broadcast carries a non-empty hash. Unknown fields are dropped.
 */
const decodeExternalTransactionStatus = (
  input: unknown
): Effect.Effect<
  typeof ExternalTransactionStatus.Type,
  ExternalProviderError
> =>
  Schema.decodeUnknownEffect(ExternalTransactionStatus)(input).pipe(
    Effect.mapError(
      (cause) =>
        new ExternalProviderError({
          cause,
          customMessage: null,
          message: "Invalid external transaction status",
        })
    )
  );

const SignatureOutcome = Schema.Union([
  SignatureSuccess,
  HostCancelled,
  SignatureError,
]);

/**
 * The hash of a transaction the host broadcast. A host that broadcast before
 * failing reports the hash with its error, so the transaction is tracked
 * rather than signed again.
 */
const toTransactionHash =
  (family: "borrow" | "yield") =>
  (result: typeof TransactionOutcome.Type): HostOutcome<TransactionHash> => {
    if (result.type === "success") return Effect.succeed(result.txHash);
    if (result.type === "error" && result.txHash !== undefined) {
      return Effect.logWarning(
        "External provider failed after broadcasting a transaction"
      ).pipe(
        Effect.annotateLogs({ error: result.error, family }),
        Effect.as(result.txHash)
      );
    }
    return failHost(result);
  };

const toSignature = (
  result: typeof SignatureOutcome.Type
): HostOutcome<WalletSignature> =>
  result.type === "success"
    ? Effect.succeed(result.signature)
    : failHost(result);

const invalidResult = (cause: unknown) =>
  new ExternalProviderError({
    cause,
    customMessage: null,
    message: "Invalid external provider result",
  });

/** An `error` that names no hash, whatever else it holds: nothing was sent. */
const isUnsentError = Schema.is(
  Schema.Struct({
    type: SignatureError.fields.type,
    txHash: Schema.optional(Schema.Null),
  })
);

/** Any other invalid result of a send may follow a broadcast. */
const invalidSendResult = (cause: unknown, result: unknown) =>
  isUnsentError(result)
    ? invalidResult(cause)
    : new WalletOutcomeUnknownError({ cause });

/**
 * Calls a host callback and decodes its result, one that can't be decoded
 * failing as `invalid`; rejections are errors.
 */
const callHost = <S extends Schema.Top, Failure>(
  call: () => Promise<unknown>,
  schema: S,
  invalid: (cause: unknown, result: unknown) => Failure
) =>
  Effect.tryPromise({ try: call, catch: toExternalProviderError }).pipe(
    Effect.flatMap((result) =>
      Schema.decodeUnknownEffect(schema)(result).pipe(
        Effect.mapError((cause) => invalid(cause, result))
      )
    )
  );

const failHost = (
  result: typeof HostCancelled.Type | typeof SignatureError.Type
): Effect.Effect<never, ExternalProviderError | ExternalProviderCancelled> =>
  result.type === "cancelled"
    ? Effect.fail(new ExternalProviderCancelled())
    : Effect.fail(hostResultError(result.error));

const hostResultError = (error: string) =>
  new ExternalProviderError({
    customMessage: error || null,
    message: error || "External provider failed",
  });

const getExternalProviderErrorMessage = (error: unknown) => {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return null;
};

const toExternalProviderError = (error: unknown) => {
  const customMessage = getExternalProviderErrorMessage(error);

  return new ExternalProviderError({
    cause: error,
    customMessage,
    message: customMessage ?? "External provider failed",
  });
};
