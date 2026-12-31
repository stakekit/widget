import { Data, Effect, Result, Schema } from "effect";

import {
  ExternalRequestId,
  TransactionHash,
  WalletSignature,
} from "../../domain/identity/identifiers";
import type {
  SKBorrowTx,
  SKTransactionStatus,
  SKTx,
  SKUntrackedExternalRequest,
  SKWallet,
  SKZamaPermitMeta,
} from "../../public-api/types";
import type { ExternalProviderSnapshot } from "../config/external-provider-snapshot";
import type { Eip712TypedData } from "./wallet-commands";
import type {
  BorrowTransactionMeta,
  WalletExternalRequestResult,
  YieldTransactionMeta,
} from "./wallet-transactions";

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

export type CurrentRef<A> = {
  readonly current: A;
};

/** A host call: its broadcast hash or signature, or why it failed. */
type HostOutcome<A> = Effect.Effect<
  A,
  ExternalProviderError | ExternalProviderCancelled
>;

export class ExternalProvider {
  constructor(private variantProvider: CurrentRef<ExternalProviderSnapshot>) {}

  /**
   * Sends a transaction through the live host wallet. With `externalRequest`,
   * for a transaction Yield records, a wallet that implements
   * `getTransactionStatus` may accept it as an External Transaction Request:
   * the host then sees `txMeta.externalRequest: true`. Otherwise the host
   * sees `txMeta` unchanged and a `pending` result is invalid.
   */
  sendTransaction(
    tx: SKTx,
    txMeta: YieldTransactionMeta,
    options?: { readonly externalRequest?: boolean }
  ): HostOutcome<TransactionHash | WalletExternalRequestResult> {
    return Effect.suspend(() => {
      const { provider } = this.variantProvider.current;
      if (
        options?.externalRequest === true &&
        hasTransactionStatusLookup(provider)
      ) {
        return callHost(
          () =>
            provider.sendTransaction(tx, { ...txMeta, externalRequest: true }),
          ExternalRequestTransactionOutcome
        ).pipe(
          Effect.map(fromLegacyOutcome),
          Effect.flatMap(
            (
              result
            ): HostOutcome<TransactionHash | WalletExternalRequestResult> =>
              result.type === "pending"
                ? Effect.succeed({
                    externalId: result.externalId,
                    reportUntracked: (status) =>
                      reportUntrackedRequest(provider, {
                        externalId: result.externalId,
                        status,
                        transactionId: txMeta.txId,
                      }),
                  })
                : toTransactionHash("yield")(result)
          )
        );
      }

      return callHost(
        () => provider.sendTransaction(tx, txMeta),
        LegacyTransactionOutcome
      ).pipe(
        Effect.map(fromLegacyOutcome),
        Effect.flatMap(toTransactionHash("yield"))
      );
    });
  }

  /**
   * The live host wallet's status of an External Transaction Request. A
   * rejection or an invalid answer is an error, never an outcome.
   */
  getTransactionStatus(
    externalId: ExternalRequestId
  ): Effect.Effect<ExternalTransactionStatus, ExternalProviderError> {
    return Effect.suspend(() => {
      const { provider } = this.variantProvider.current;
      if (!hasTransactionStatusLookup(provider)) {
        return Effect.fail(
          new ExternalProviderError({
            customMessage: null,
            message: "Transaction status capability is unavailable",
          })
        );
      }

      return Effect.tryPromise({
        try: () => provider.getTransactionStatus(externalId),
        catch: toExternalProviderError,
      }).pipe(Effect.flatMap(decodeExternalTransactionStatus));
    });
  }

  sendBorrowTransaction(
    tx: SKBorrowTx,
    txMeta: BorrowTransactionMeta
  ): HostOutcome<TransactionHash> {
    return Effect.suspend(() => {
      const config = this.variantProvider.current;
      if (!config.borrow) {
        return Effect.fail(
          new ExternalProviderError({
            customMessage: null,
            message: "Borrow transaction capability is unavailable",
          })
        );
      }

      return callHost(
        () => config.provider.sendBorrowTransaction(tx, txMeta),
        TransactionOutcome
      ).pipe(Effect.flatMap(toTransactionHash("borrow")));
    });
  }

  switchChain({ chainId }: { chainId: number }) {
    return Effect.tryPromise({
      try: () => this.variantProvider.current.provider.switchChain(chainId),
      catch: (cause) =>
        new ExternalProviderError({
          cause,
          customMessage: null,
          message: "Failed to switch chain",
        }),
    });
  }

  signMessage(messageHash: string): HostOutcome<WalletSignature> {
    return Effect.suspend(() =>
      callHost(
        () => this.variantProvider.current.provider.signMessage(messageHash),
        LegacySignatureOutcome
      ).pipe(
        // A bare string is the legacy success shape.
        Effect.map((result) =>
          typeof result === "string"
            ? { type: "success" as const, signature: result }
            : result
        ),
        Effect.flatMap(toSignature)
      )
    );
  }

  signTypedData(
    typedData: Eip712TypedData,
    txMeta: BorrowTransactionMeta
  ): HostOutcome<WalletSignature> {
    return Effect.suspend(() => {
      const config = this.variantProvider.current;
      if (!config.borrow) {
        return Effect.fail(
          new ExternalProviderError({
            customMessage: null,
            message: "Borrow typed-data signing capability is unavailable",
          })
        );
      }

      return callHost(
        () => config.provider.signTypedData(typedData, txMeta),
        SignatureOutcome
      ).pipe(Effect.flatMap(toSignature));
    });
  }

  canSignZamaPermit(): boolean {
    return hasZamaPermitSigner(this.variantProvider.current.provider);
  }

  signZamaPermit(
    typedData: Eip712TypedData,
    meta: SKZamaPermitMeta
  ): HostOutcome<WalletSignature> {
    return Effect.suspend(() => {
      const provider = this.variantProvider.current.provider;
      if (!hasZamaPermitSigner(provider)) {
        return Effect.fail(
          new ExternalProviderError({
            customMessage: null,
            message: "Zama permit signing capability is unavailable",
          })
        );
      }

      return callHost(
        () => provider.signZamaPermit(typedData, meta),
        SignatureOutcome
      ).pipe(Effect.flatMap(toSignature));
    });
  }
}

/**
 * Tells `provider` that Yield refused to register a request it holds. A host
 * without the callback, or whose callback throws or rejects, misses it.
 */
const reportUntrackedRequest = (
  provider: ExternalProviderSnapshot["provider"],
  request: SKUntrackedExternalRequest
): Effect.Effect<void> =>
  Effect.tryPromise({
    // Typed as returning nothing, but a host may still pass an async function.
    try: async () => provider.onExternalRequestUntracked?.(request),
    catch: toExternalProviderError,
  }).pipe(
    Effect.catch((cause) =>
      Effect.logWarning("Untracked External Request callback failed").pipe(
        Effect.annotateLogs({ cause, externalId: request.externalId })
      )
    )
  );

const hasTransactionStatusLookup = <
  P extends Pick<SKWallet, "getTransactionStatus">,
>(
  provider: P
): provider is P & Required<Pick<SKWallet, "getTransactionStatus">> =>
  typeof provider.getTransactionStatus === "function";

/**
 * Whether the host wallet, as configured now, can follow External
 * Transaction Requests (`getTransactionStatus`): the one gate for the
 * reconciliation, the Layouts' banner and the Steps notice.
 */
export const canTrackExternalRequests = <
  H extends Readonly<{ provider: Pick<SKWallet, "getTransactionStatus"> }>,
>(
  host: H | undefined
): host is H => host !== undefined && hasTransactionStatusLookup(host.provider);

const hasZamaPermitSigner = (
  provider: ExternalProviderSnapshot["provider"]
): provider is ExternalProviderSnapshot["provider"] &
  Required<Pick<SKWallet, "signZamaPermit">> =>
  typeof provider.signZamaPermit === "function";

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

const ExternalRequestTransactionOutcome = Schema.Union([
  TransactionHash,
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

const ExternalTransactionStatus = Schema.Union([
  Schema.Struct({
    status: Schema.Literals(["pending", "approved"]),
    approvals: Schema.optionalKey(
      Schema.Struct({
        received: ApprovalCount,
        required: ApprovalCount.check(Schema.isGreaterThanOrEqualTo(1)),
      })
    ),
    url: Schema.optionalKey(RequestUrl),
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
export type ExternalTransactionStatus = typeof ExternalTransactionStatus.Type;

// Taking the public type checks that the schema covers every status it lists.
const decodeExternalTransactionStatus = (
  answer: SKTransactionStatus
): Effect.Effect<ExternalTransactionStatus, ExternalProviderError> =>
  Schema.decodeEffect(ExternalTransactionStatus)(answer).pipe(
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

/** Yield callbacks also accept the legacy bare string. */
const LegacyTransactionOutcome = Schema.Union([
  TransactionHash,
  ...TransactionOutcome.members,
]);

/** `outcome` in the tagged shape: a bare string is the broadcast hash. */
const fromLegacyOutcome = <A extends { readonly type: string }>(
  outcome: A | TransactionHash
) =>
  typeof outcome === "string"
    ? { type: "success" as const, txHash: outcome }
    : outcome;

const LegacySignatureOutcome = Schema.Union([
  WalletSignature,
  ...SignatureOutcome.members,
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

/** Calls a host callback and decodes its result; rejections are errors. */
const callHost = <S extends Schema.Top>(
  call: () => Promise<unknown>,
  schema: S
) =>
  Effect.tryPromise({ try: call, catch: toExternalProviderError }).pipe(
    Effect.flatMap((result) =>
      Schema.decodeUnknownEffect(schema)(result).pipe(
        Effect.mapError(
          (cause) =>
            new ExternalProviderError({
              cause,
              customMessage: null,
              message: "Invalid external provider result",
            })
        )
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
