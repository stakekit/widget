import { Match } from "effect";

import type { DirectTransaction } from "../../../domain/action/direct-transaction.ts";
import { compareYieldSteps } from "../../../domain/activity/action-capabilities.ts";
import type { Action as BorrowAction } from "../../../domain/borrow/action.ts";
import type {
  ActionTransaction,
  YieldAction,
} from "../../../domain/earn/action-models.ts";
import type { UnsuccessfulExternalStatus } from "../../../domain/earn/external-request.ts";
import {
  type TransactionHash,
  TransactionWorkflowId,
} from "../../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  type DirectTransactionRecord,
  TransactionExternalRequestError,
  type TransactionSignFailureReason,
  type TransactionWorkflowInput,
  TransactionWorkflowInputError,
  type YieldTransactionWorkflowInput,
} from "../transaction-workflow-model.ts";
import {
  getCurrentTransactionWorkflowBatch,
  getCurrentTransactionWorkflowTransaction,
  isSubmissionOver,
  isTransactionDone,
  type TransactionWorkflowBatch,
  type TransactionWorkflowContext,
  type TransactionWorkflowDomainContext,
  type TransactionWorkflowSource,
  type TransactionWorkflowTransaction,
  type TransactionWorkflowState,
  type TransactionWorkflowTransactionFor,
  type TransactionWorkflowTransactionState,
} from "./state.ts";

// Yield and Borrow transactions share one status set.
type TransactionWorkflowRemoteStatus =
  YieldAction["transactions"][number]["status"];

/**
 * How far each remote status says a transaction got, `null` when nothing was
 * submitted for it. One whose payload the API holds, or whose hash the chain
 * does not show yet, may still land: it is confirmed, never signed again.
 * Every status is classified, so a new one must be placed here.
 */
const remoteProgress = {
  NOT_FOUND: "Broadcast",
  CREATED: null,
  BLOCKED: null,
  WAITING_FOR_SIGNATURE: null,
  SIGNED: "Broadcast",
  BROADCASTED: "Broadcast",
  PENDING: "Broadcast",
  CONFIRMED: "Confirmed",
  FAILED: null,
  SKIPPED: "Skipped",
} as const satisfies Record<
  TransactionWorkflowRemoteStatus,
  "Broadcast" | "Confirmed" | "Skipped" | null
>;

export const isTransactionWorkflowDoneStatus = (
  status: TransactionWorkflowRemoteStatus
) =>
  remoteProgress[status] === "Confirmed" ||
  remoteProgress[status] === "Skipped";

/**
 * The status a Borrow action's own status gives all its transactions; `null`
 * while each has its own. A stale action's may still be on their way.
 */
export const borrowActionOutcome = (
  status: BorrowAction["status"]
): "CONFIRMED" | "FAILED" | null => {
  switch (status) {
    case "SUCCESS":
      return "CONFIRMED";
    case "FAILED":
    case "CANCELED":
      return "FAILED";
    default:
      return null;
  }
};

/** The explorer link a Yield transaction was created with. */
export const createdLink = (source: TransactionWorkflowSource): string | null =>
  source._tag === "Yield" ? (source.transaction.explorerUrl ?? null) : null;

/** The hash Yield already held; a Borrow transaction carries none. */
const createdHash = (
  source: TransactionWorkflowSource
): TransactionHash | null =>
  source._tag === "Yield" ? source.transaction.hash : null;

type ApiSource = Exclude<
  TransactionWorkflowSource,
  { readonly _tag: "Direct" }
>;

const createdState = (
  source: ApiSource
): TransactionWorkflowTransactionState => {
  switch (remoteProgress[source.transaction.status]) {
    case "Broadcast":
      return {
        _tag: "Broadcast",
        hash: createdHash(source),
        link: null,
        submitted: true,
      };
    case "Confirmed":
      return {
        _tag: "Confirmed",
        hash: createdHash(source),
        link: createdLink(source),
      };
    case "Skipped":
      return { _tag: "Skipped" };
    case null:
      // An External Request Yield records is already registered.
      return source._tag === "Yield" && source.transaction.external !== null
        ? {
            _tag: "HostHeld",
            id: source.transaction.external.id,
            progress: null,
            registered: true,
          }
        : { _tag: "Unsigned" };
  }
};

const toTransaction = (source: ApiSource): TransactionWorkflowTransaction => ({
  source,
  state: createdState(source),
});

const recordedState = (
  record: DirectTransactionRecord | undefined
): TransactionWorkflowTransactionState => {
  if (!record) return { _tag: "Unsigned" };
  return record._tag === "Confirmed"
    ? { _tag: "Confirmed", hash: record.hash, link: null }
    : { _tag: "Broadcast", hash: record.hash, link: null, submitted: true };
};

/**
 * A Direct transaction resumes from what its Ledger recorded: a sent one is
 * confirmed by its hash, a confirmed one is done. Until a wrap was sent, an
 * approval that confirmed earlier proves nothing about the allowance now, so
 * it is checked again; once one was, the wrap spent what the approval set.
 */
const toDirectTransaction = ({
  recorded,
  transaction,
  wrapped,
}: {
  readonly recorded: DirectTransactionRecord | undefined;
  readonly transaction: DirectTransaction;
  readonly wrapped: boolean;
}): TransactionWorkflowTransaction => ({
  source: { _tag: "Direct", transaction },
  state: recordedState(
    recorded?._tag === "Confirmed" && transaction.approval && !wrapped
      ? undefined
      : recorded
  ),
});

const makeYieldTransactionWorkflowBatch = (
  transactions: YieldAction["transactions"]
): TransactionWorkflowBatch => ({
  currentStep: 1,
  id: "yield",
  totalSteps: 1,
  transactions: transactions
    .toSorted(compareYieldSteps)
    .map((transaction) => toTransaction({ _tag: "Yield", transaction })),
});

export const makeBorrowTransactionWorkflowBatch = (
  action: BorrowAction
): TransactionWorkflowBatch => ({
  currentStep: action.currentStep,
  id: `borrow-step-${action.currentStep}`,
  totalSteps: action.totalSteps,
  transactions: action.transactions.map((transaction) =>
    toTransaction({ _tag: "Borrow", transaction })
  ),
});

/** A confidential workflow is named after its yield until its action exists. */
export const getTransactionWorkflowId = (
  domain: TransactionWorkflowDomainContext
): TransactionWorkflowId =>
  TransactionWorkflowId.make(
    Match.value(domain).pipe(
      Match.tag(
        "Yield",
        ({ actionMeta, yieldId }) =>
          actionMeta?.actionId ?? `confidential:${yieldId}`
      ),
      Match.tag("Borrow", ({ action }) => action.id),
      Match.exhaustive
    )
  );

const toTransactionWorkflowDomain = (
  input: TransactionWorkflowInput
): TransactionWorkflowDomainContext =>
  Match.value(input).pipe(
    Match.tag(
      "Yield",
      ({
        actionMeta,
        previewedAt = null,
        yieldId,
      }): TransactionWorkflowDomainContext => ({
        _tag: "Yield",
        actionMeta,
        previewedAt,
        verifiedAt: null,
        yieldId,
      })
    ),
    Match.tag(
      "Confidential",
      ({ yieldId }): TransactionWorkflowDomainContext => ({
        _tag: "Yield",
        actionMeta: null,
        previewedAt: null,
        verifiedAt: null,
        yieldId,
      })
    ),
    Match.tag("Borrow", ({ action }): TransactionWorkflowDomainContext => ({
      _tag: "Borrow",
      action,
    })),
    Match.exhaustive
  );

/** Why an action of `address` on `networks` is not `owner`'s; null when it is. */
const describeScopeMismatch = (
  owner: WalletScopeOwner,
  address: WalletScopeOwner["address"],
  networks: ReadonlyArray<string>
): string | null => {
  if (!sameWalletScopeOwner(owner, { address, network: owner.network })) {
    return "The transaction workflow action does not belong to its captured wallet scope.";
  }
  return networks.every((network) => network === owner.network)
    ? null
    : "The transaction workflow contains a transaction outside its captured wallet network.";
};

/** Why a Borrow action cannot run for `owner`; null when it can. */
export const describeBorrowActionMismatch = (
  action: BorrowAction,
  owner: WalletScopeOwner
): string | null => {
  const mismatch = describeScopeMismatch(
    owner,
    action.address,
    action.transactions.map(({ network }) => network)
  );
  if (mismatch !== null) return mismatch;
  return action.transactions.every((transaction) =>
    sameWalletScopeOwner(owner, transaction)
  )
    ? null
    : "The transaction workflow contains a transaction outside its captured wallet scope.";
};

export const validateTransactionWorkflowInput = (
  input: TransactionWorkflowInput
): TransactionWorkflowInputError | null => {
  const workflowId = getTransactionWorkflowId(
    toTransactionWorkflowDomain(input)
  );
  const fail = (message: string) =>
    new TransactionWorkflowInputError({ message, workflowId });
  if (input._tag === "Borrow") {
    const mismatch = describeBorrowActionMismatch(
      input.action,
      input.walletScope
    );
    return mismatch === null ? null : fail(mismatch);
  }
  // A confidential workflow's transactions are validated once it has prepared
  // them.
  const { actionAddress, networks } =
    input._tag === "Yield"
      ? {
          actionAddress: input.actionMeta.address,
          networks: input.transactions.map(({ network }) => network),
        }
      : { actionAddress: input.preparation.command.address, networks: [] };

  if (!actionAddress) {
    return fail("The transaction workflow has no action wallet address.");
  }

  const mismatch = describeScopeMismatch(
    input.walletScope,
    actionAddress,
    networks
  );
  return mismatch === null ? null : fail(mismatch);
};

const withCurrentTransaction = (
  context: Omit<
    TransactionWorkflowContext,
    "currentBatchIndex" | "currentTransactionIndex"
  > & { readonly batches: readonly [TransactionWorkflowBatch] }
): TransactionWorkflowContext => {
  const currentTransactionIndex = context.batches[0].transactions.findIndex(
    (transaction) => !isTransactionDone(transaction)
  );

  return {
    ...context,
    currentBatchIndex: currentTransactionIndex === -1 ? null : 0,
    currentTransactionIndex:
      currentTransactionIndex === -1 ? null : currentTransactionIndex,
  };
};

const initializeTransactionWorkflowContext = (
  input: TransactionWorkflowInput,
  recorded: ReadonlyMap<DirectTransaction["id"], DirectTransactionRecord>
): TransactionWorkflowContext =>
  Match.value(input).pipe(
    Match.tag("Yield", (input) =>
      withCurrentTransaction({
        batches: [makeYieldTransactionWorkflowBatch(input.transactions)],
        domain: toTransactionWorkflowDomain(input),
        finalize: null,
        preparation: null,
        submissions: [],
      })
    ),
    // Nothing is current until the action is prepared.
    Match.tag("Confidential", (input): TransactionWorkflowContext => {
      const wrapped = input.conversion.some(
        ({ id, type }) => type === "WRAP" && recorded.has(id)
      );
      return {
        batches: [
          {
            ...makeYieldTransactionWorkflowBatch([]),
            transactions: input.conversion.map((transaction) =>
              toDirectTransaction({
                recorded: recorded.get(transaction.id),
                transaction,
                wrapped,
              })
            ),
          },
        ],
        currentBatchIndex: null,
        currentTransactionIndex: null,
        domain: toTransactionWorkflowDomain(input),
        finalize: null,
        preparation: {
          done: false,
          step: input.preparation._tag === "Encrypt" ? "encrypt" : "decrypt",
        },
        submissions: [],
      };
    }),
    Match.tag("Borrow", (input) =>
      withCurrentTransaction({
        batches: [makeBorrowTransactionWorkflowBatch(input.action)],
        domain: toTransactionWorkflowDomain(input),
        finalize: null,
        preparation: null,
        submissions: [],
      })
    ),
    Match.exhaustive
  );

/** The failure of `context`'s current transaction its host ended. */
export const makeExternalRequestEndedError = (
  context: TransactionWorkflowContext,
  outcome: UnsuccessfulExternalStatus
) =>
  new TransactionExternalRequestError({
    batchId: getCurrentTransactionWorkflowBatch(context)?.id ?? "unknown",
    message: `The host ended the External Request as ${outcome}.`,
    outcome,
    transactionId:
      getCurrentTransactionWorkflowTransaction(context)?.source.transaction
        .id ?? null,
    workflowId: getTransactionWorkflowId(context.domain),
  });

/** What runs next for a current transaction. */
const stageOf = ({
  source,
  state,
}: TransactionWorkflowTransaction): TransactionWorkflowStage => {
  switch (state._tag) {
    case "Asked":
      return { _tag: "Sign" };
    case "Unsigned":
      // A Borrow transaction with nothing to sign is only confirmed.
      return source._tag === "Borrow" &&
        source.transaction.signablePayload == null
        ? { _tag: "Confirm" }
        : { _tag: "Sign" };
    case "Signed":
      return { _tag: "Submit" };
    case "HostHeld":
      return { _tag: state.registered ? "AwaitExternal" : "Submit" };
    case "Broadcast":
      return { _tag: state.submitted ? "Confirm" : "Submit" };
    case "Confirmed":
    case "Skipped":
      return { _tag: "Confirm" };
  }
};

/**
 * The state a workflow starts in. A confidential one resumes the Direct
 * transactions its Ledger `recorded`.
 */
export const initializeTransactionWorkflow = (
  input: TransactionWorkflowInput,
  recorded: ReadonlyMap<
    DirectTransaction["id"],
    DirectTransactionRecord
  > = new Map()
): TransactionWorkflowState => {
  const context = initializeTransactionWorkflowContext(input, recorded);

  if (input._tag === "Confidential") return { _tag: "Preparing", context };

  if (input._tag === "Borrow" && input.action.status === "SUCCESS") {
    return { _tag: "Completed", context };
  }

  const current = getCurrentTransactionWorkflowTransaction(context);

  if (!current) {
    if (input._tag === "Borrow" && input.action.hasNextStep) {
      return { _tag: "Advancing", context };
    }

    return { _tag: "Disabled", context };
  }

  // A broadcast wins over a host report: it is confirmed.
  if (
    current.state._tag === "HostHeld" &&
    current.source._tag === "Yield" &&
    current.source.transaction.external?._tag === "Ended"
  ) {
    return {
      _tag: "ExternalEnded",
      context,
      error: makeExternalRequestEndedError(
        context,
        current.source.transaction.external.outcome
      ),
    };
  }

  switch (stageOf(current)._tag) {
    case "AwaitExternal":
      return { _tag: "AwaitingExternal", context };
    case "Confirm":
      return { _tag: "Confirming", context };
    default:
      return { _tag: "Signing", context };
  }
};

/**
 * A confidential workflow's context once it prepared its action: the action's
 * transactions follow the ones the workflow already holds, and sign with its
 * meta. An instant exit's finalize prepares a second action this way.
 */
export const attachPreparedYieldAction = ({
  context,
  prepared,
}: {
  readonly context: TransactionWorkflowContext;
  readonly prepared: YieldTransactionWorkflowInput;
}): TransactionWorkflowContext => {
  const held = context.batches[0] ?? makeYieldTransactionWorkflowBatch([]);
  const { finalize } = context;
  const finalizing = finalize !== null && !finalize.done;

  return withCurrentTransaction({
    ...context,
    batches: [
      {
        ...held,
        transactions: [
          ...held.transactions,
          ...makeYieldTransactionWorkflowBatch(prepared.transactions)
            .transactions,
        ],
      },
    ],
    domain: {
      _tag: "Yield",
      actionMeta: prepared.actionMeta,
      previewedAt: prepared.previewedAt ?? null,
      verifiedAt: null,
      yieldId: prepared.yieldId,
    },
    finalize: finalizing ? { ...finalize, done: true } : finalize,
    preparation:
      finalizing || !context.preparation
        ? context.preparation
        : { ...context.preparation, done: true },
  });
};

export function getCurrentTransactionWorkflowTransactionFor(
  context: TransactionWorkflowContext,
  kind: "Yield"
): TransactionWorkflowTransactionFor<"Yield"> | null;
export function getCurrentTransactionWorkflowTransactionFor(
  context: TransactionWorkflowContext,
  kind: "Direct"
): TransactionWorkflowTransactionFor<"Direct"> | null;
export function getCurrentTransactionWorkflowTransactionFor(
  context: TransactionWorkflowContext,
  kind: "Borrow"
): TransactionWorkflowTransactionFor<"Borrow"> | null;
export function getCurrentTransactionWorkflowTransactionFor(
  context: TransactionWorkflowContext,
  kind: TransactionWorkflowSource["_tag"]
): TransactionWorkflowTransaction | null {
  const current = getCurrentTransactionWorkflowTransaction(context);

  return current?.source._tag === kind ? current : null;
}

export const updateCurrentTransactionWorkflowTransaction = ({
  context,
  update,
}: {
  readonly context: TransactionWorkflowContext;
  readonly update: (
    current: TransactionWorkflowTransaction
  ) => TransactionWorkflowTransaction;
}): TransactionWorkflowContext => {
  if (
    context.currentBatchIndex === null ||
    context.currentTransactionIndex === null
  ) {
    return context;
  }

  return {
    ...context,
    batches: context.batches.map((batch, batchIndex) =>
      batchIndex === context.currentBatchIndex
        ? {
            ...batch,
            transactions: batch.transactions.map((transaction, index) =>
              index === context.currentTransactionIndex
                ? update(transaction)
                : transaction
            ),
          }
        : batch
    ),
  };
};

/**
 * `context` with its current step as Yield `recorded` it, once another session
 * sent it: this workflow then confirms it. Null while nobody did.
 */
export const adoptSentTransaction = (
  context: TransactionWorkflowContext,
  recorded: ActionTransaction
): TransactionWorkflowContext | null => {
  const adopted = toTransaction({ _tag: "Yield", transaction: recorded });
  return adopted.state._tag === "Broadcast" ||
    adopted.state._tag === "Confirmed"
    ? updateCurrentTransactionWorkflowTransaction({
        context,
        update: () => adopted,
      })
    : null;
};

/** `context` once the wallet was asked for its current transaction. */
export const markCurrentTransactionWorkflowTransactionAsked = (
  context: TransactionWorkflowContext
): TransactionWorkflowContext =>
  updateCurrentTransactionWorkflowTransaction({
    context,
    // Following a proposal asks for nothing new.
    update: (current) =>
      current.state._tag === "Asked"
        ? current
        : { source: current.source, state: { _tag: "Asked", proposed: false } },
  });

/**
 * `context` after its current transaction was not signed, for a reason tagged
 * `reason`. A proposal its Safe's owners can still approve stays one until the
 * wallet says otherwise, which a wallet that is away does not.
 */
export const markCurrentTransactionWorkflowTransactionUnsigned = (
  context: TransactionWorkflowContext,
  reason: TransactionSignFailureReason["_tag"]
): TransactionWorkflowContext =>
  updateCurrentTransactionWorkflowTransaction({
    context,
    update: (current) => {
      const { source, state } = current;
      if (reason === "WalletProposalPending") {
        return { source, state: { _tag: "Asked", proposed: true } };
      }
      return state._tag === "Asked" && reason !== "WalletUnavailable"
        ? { source, state: { _tag: "Unsigned" } }
        : current;
    },
  });

/**
 * The state of a transaction once confirmed, linked at `explorerUrl` when the
 * confirmation gave one. One nothing needed stays skipped.
 */
const confirmedState = (
  { source, state }: TransactionWorkflowTransaction,
  explorerUrl: string | null
): TransactionWorkflowTransactionState => {
  switch (state._tag) {
    case "Skipped":
      return state;
    case "Broadcast":
    case "Confirmed":
      return {
        _tag: "Confirmed",
        hash: state.hash,
        link: explorerUrl ?? state.link ?? createdLink(source),
      };
    case "Unsigned":
    case "Asked":
    case "Signed":
    case "HostHeld":
      return {
        _tag: "Confirmed",
        hash: createdHash(source),
        link: explorerUrl ?? createdLink(source),
      };
  }
};

/**
 * A local state after the API reported `status`: a finished transaction
 * changes it, and so does one submitted elsewhere, which this workflow must
 * not sign. One this workflow sent is never skipped.
 */
const reconciledState = (
  transaction: TransactionWorkflowTransaction,
  status: TransactionWorkflowRemoteStatus
): TransactionWorkflowTransactionState => {
  const { source, state } = transaction;
  if (isTransactionDone(transaction)) return state;
  switch (remoteProgress[status]) {
    case null:
      return state;
    case "Broadcast":
      return state._tag === "Unsigned"
        ? {
            _tag: "Broadcast",
            hash: createdHash(source),
            link: null,
            submitted: true,
          }
        : state;
    case "Skipped":
      return state._tag === "Broadcast"
        ? confirmedState(transaction, null)
        : { _tag: "Skipped" };
    case "Confirmed":
      return confirmedState(transaction, null);
  }
};

/**
 * Applies a Borrow action response to every transaction of the current batch,
 * matched by transaction identity. Remote status and payload facts replace the
 * local snapshot; what this workflow signed and sent is kept.
 */
export const reconcileBorrowTransactionWorkflowBatch = ({
  action,
  context,
}: {
  readonly action: BorrowAction;
  readonly context: TransactionWorkflowContext;
}): TransactionWorkflowContext => {
  const remoteById = new Map(
    action.transactions.map((transaction) => [transaction.id, transaction])
  );

  return {
    ...context,
    batches: context.batches.map((batch, batchIndex) =>
      batchIndex === context.currentBatchIndex
        ? {
            ...batch,
            transactions: batch.transactions.map((transaction) => {
              const remote =
                transaction.source._tag === "Borrow"
                  ? remoteById.get(transaction.source.transaction.id)
                  : undefined;

              return remote
                ? {
                    source: { _tag: "Borrow", transaction: remote },
                    state: reconciledState(transaction, remote.status),
                  }
                : transaction;
            }),
          }
        : batch
    ),
    domain: { _tag: "Borrow", action },
  };
};

const selectNextTransactionWorkflowTransaction = (
  context: TransactionWorkflowContext
): TransactionWorkflowContext => {
  const batch = getCurrentTransactionWorkflowBatch(context);

  if (!batch) return context;

  const currentIndex = context.currentTransactionIndex ?? -1;
  const nextIndex = batch.transactions.findIndex(
    (transaction, index) =>
      index > currentIndex && !isTransactionDone(transaction)
  );

  return {
    ...context,
    currentTransactionIndex: nextIndex === -1 ? null : nextIndex,
  };
};

/** Moves past the current transaction without signing it: nothing needs it. */
export const skipCurrentTransactionWorkflowTransaction = (
  context: TransactionWorkflowContext
): TransactionWorkflowContext =>
  selectNextTransactionWorkflowTransaction(
    updateCurrentTransactionWorkflowTransaction({
      context,
      update: ({ source }) => ({ source, state: { _tag: "Skipped" } }),
    })
  );

/**
 * Marks the current transaction confirmed, then selects the next one; a
 * `terminal` confirmation leaves nothing current.
 */
export const confirmCurrentTransactionWorkflowTransaction = ({
  context,
  explorerUrl,
  terminal,
}: {
  readonly context: TransactionWorkflowContext;
  /** The link the confirmation gave, if any. */
  readonly explorerUrl: string | null;
  readonly terminal: boolean;
}): TransactionWorkflowContext => {
  const confirmed = updateCurrentTransactionWorkflowTransaction({
    context,
    update: (current) => ({
      source: current.source,
      state: confirmedState(current, explorerUrl),
    }),
  });

  return terminal
    ? { ...confirmed, currentTransactionIndex: null }
    : selectNextTransactionWorkflowTransaction(confirmed);
};

/**
 * Runs `transaction` before the current one; it becomes current. One that ran
 * before runs again in its own place.
 */
export const insertBeforeCurrentTransactionWorkflowTransaction = (
  context: TransactionWorkflowContext,
  transaction: DirectTransaction
): TransactionWorkflowContext => {
  const { currentBatchIndex, currentTransactionIndex } = context;
  if (currentBatchIndex === null || currentTransactionIndex === null) {
    return context;
  }
  const heldIndex =
    context.batches[currentBatchIndex]?.transactions.findIndex(
      ({ source }) => source.transaction.id === transaction.id
    ) ?? -1;
  const index = heldIndex === -1 ? currentTransactionIndex : heldIndex;

  return {
    ...context,
    currentTransactionIndex: index,
    batches: context.batches.map((batch, batchIndex) =>
      batchIndex === currentBatchIndex
        ? {
            ...batch,
            transactions: batch.transactions.toSpliced(
              index,
              heldIndex === -1 ? 0 : 1,
              toDirectTransaction({
                recorded: undefined,
                transaction,
                wrapped: false,
              })
            ),
          }
        : batch
    ),
  };
};

export const appendTransactionWorkflowBatch = ({
  batch,
  context,
  domain,
}: {
  readonly batch: TransactionWorkflowBatch;
  readonly context: TransactionWorkflowContext;
  readonly domain: TransactionWorkflowDomainContext;
}): TransactionWorkflowContext => {
  const existingIndex = context.batches.findIndex(
    (candidate) => candidate.id === batch.id
  );
  const batches =
    existingIndex === -1 ? [...context.batches, batch] : context.batches;
  const batchIndex = existingIndex === -1 ? batches.length - 1 : existingIndex;
  const currentTransactionIndex = batches[batchIndex]?.transactions.findIndex(
    (transaction) => !isTransactionDone(transaction)
  );

  return {
    ...context,
    batches,
    currentBatchIndex: batchIndex,
    currentTransactionIndex:
      currentTransactionIndex == null || currentTransactionIndex === -1
        ? null
        : currentTransactionIndex,
    domain,
  };
};

/** What a workflow runs next. */
export type TransactionWorkflowStage =
  | { readonly _tag: "Prepare" }
  | { readonly _tag: "Sign" }
  | { readonly _tag: "Submit" }
  /**
   * A retried submission first asks the API what became of the one that
   * failed, whose payload the API may have `refused`.
   */
  | { readonly _tag: "Reconcile"; readonly refused: boolean }
  /** The host broadcasts or ends the registered External Request. */
  | { readonly _tag: "AwaitExternal" }
  | { readonly _tag: "Confirm" }
  /** A retried Advance first reconciles the Borrow action it failed on. */
  | { readonly _tag: "Advance"; readonly reconcile: boolean }
  | { readonly _tag: "Complete" };

export type TransactionWorkflowStep =
  /** The workflow starts from the state it was created in. */
  | { readonly _tag: "Start"; readonly state: TransactionWorkflowState }
  /** A stage succeeded: the current transaction decides what runs next. */
  | { readonly _tag: "Continue"; readonly context: TransactionWorkflowContext }
  /** A Retry answers the failed state it was dispatched from. */
  | { readonly _tag: "Retry"; readonly state: TransactionWorkflowState };

/** Whether asking the wallet again may help. */
const canSignAgain = (reason: TransactionSignFailureReason): boolean => {
  switch (reason._tag) {
    case "DecodeFailed":
    case "MissingBorrowMeta":
    case "MissingUnsignedPayload":
    case "NextStepInvalid":
    case "NextStepExpired":
    case "OutsideWalletScope":
    case "UnsupportedBorrowSigningFormat":
    case "WalletOutcomeUnknown":
    case "WalletRequestUnsupported":
      return false;
    case "WalletRequestCancelled":
      return !reason.expired;
    case "EstimateFailed":
    case "NextStepUnavailable":
    case "WalletOperationFailed":
    case "WalletProposalPending":
    case "WalletUnavailable":
      return true;
  }
};

/** The stage `step` leads to, or `null` when the workflow waits. */
export const getNextTransactionWorkflowStage = (
  step: TransactionWorkflowStep
): TransactionWorkflowStage | null => {
  if (step._tag === "Continue") {
    const current = getCurrentTransactionWorkflowTransaction(step.context);

    if (!current) return { _tag: "Advance", reconcile: false };

    return stageOf(current);
  }

  const { state } = step;
  const retry = step._tag === "Retry";

  switch (state._tag) {
    case "Preparing":
      return retry ? null : { _tag: "Prepare" };
    case "Signing":
      return retry ? null : { _tag: "Sign" };
    case "AwaitingExternal":
      return retry ? null : { _tag: "AwaitExternal" };
    // The action ended with the request: a new attempt is a new action.
    case "ExternalEnded":
      return null;
    case "Confirming":
      return retry ? null : { _tag: "Confirm" };
    case "Advancing":
      return retry ? null : { _tag: "Advance", reconcile: false };
    case "Completed":
      return retry ? null : { _tag: "Complete" };
    case "PrepareFailed":
      return retry && state.error.retryable ? { _tag: "Prepare" } : null;
    case "SignFailed":
      return retry && canSignAgain(state.error.reason)
        ? { _tag: "Sign" }
        : null;
    case "SubmissionFailed": {
      if (!retry || isSubmissionOver(state.error)) return null;
      const current = getCurrentTransactionWorkflowTransaction(state.context);
      // Nothing is left to submit once the node refused what was signed.
      if (current?.state._tag === "Unsigned") return { _tag: "Sign" };
      // The node knows a Direct transaction by its hash, and Yield an External
      // Request it failed to register by its ID, so either is simply sent again.
      return current?.source._tag === "Direct" ||
        state.error.outcome === "NotRegistered"
        ? { _tag: "Submit" }
        : { _tag: "Reconcile", refused: state.error.refused };
    }
    case "ConfirmationFailed": {
      if (!retry) return null;
      switch (state.error.outcome) {
        case "Failed":
          return null;
        case "Unconfirmed":
          return { _tag: "Confirm" };
        case "ApprovedTooLittle":
        case "Dropped":
        case "Reverted":
          return { _tag: "Sign" };
      }
    }
    case "AdvanceFailed":
      return retry ? { _tag: "Advance", reconcile: true } : null;
    // A workflow never starts mid-submission: its signature was not kept.
    case "Disabled":
    case "Submitting":
      return null;
  }
};
