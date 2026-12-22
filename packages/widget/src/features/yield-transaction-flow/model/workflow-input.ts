/**
 * What a Yield flow's Execution runs (spec §5): the Handoff's source, the
 * action Review previewed or a confidential vault's preparation, as the
 * Transaction Workflow's input. Rewritten from the old package's
 * `workflow-input.ts` over the Review intakes.
 */
import type { DateTime } from "effect";

import type { DirectTransaction } from "../../../domain/action/direct-transaction.ts";
import type { YieldAction } from "../../../domain/earn/action-models.ts";
import type { ConfidentialPreparation } from "../../../domain/earn/confidential-vault.ts";
import { getConfidentialChainId } from "../../../domain/earn/confidential.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import {
  ConfidentialTransactionWorkflowInput,
  type DirectTransactionLedger,
  makeYieldTransactionWorkflowInput,
  type TransactionWorkflowInput,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { resolveYieldSummaryView } from "../../yield-summary/index.ts";
import { continuationInputToken, type FlowIntake } from "./continuation.ts";
import type { PlannedStepType } from "./execution.ts";

/**
 * What an Execution runs: Review's previewed action, or, for a confidential
 * vault, the preparation its workflow creates the action from once the
 * amount is encrypted or decrypted, with the action Review prepared.
 */
export type ExecutionSource =
  | Readonly<{
      _tag: "Action";
      action: YieldAction;
      /** When Review previewed it; null for one continued from Activity. */
      previewedAt: DateTime.Utc | null;
    }>
  | Readonly<{
      _tag: "Prepare";
      /**
       * The approve and wrap before it, planned when the user confirmed so
       * Steps lists them at once.
       */
      conversion: ReadonlyArray<DirectTransaction>;
      /** What the Review it was confirmed on already sent of it. */
      ledger: DirectTransactionLedger;
      preparation: ConfidentialPreparation;
      /** The action Review created from `preparation`. */
      prepared: YieldAction | null;
      /** Presentation only: the Planned Steps Steps lists until it prepares them. */
      plannedStepTypes: ReadonlyArray<PlannedStepType>;
    }>;

/** The Planned Steps Steps lists until a confidential action is prepared. */
export const plannedStepsOf = (
  source: ExecutionSource
): ReadonlyArray<PlannedStepType> =>
  source._tag === "Prepare" ? source.plannedStepTypes : [];

/** The token the action spends or moves. */
const inputTokenOf = (flow: FlowIntake): Token => {
  switch (flow._tag) {
    case "Continue":
      return continuationInputToken(flow.intake);
    case "Enter":
      return flow.intake.selectedToken;
    case "Exit":
      return flow.intake.unstakeToken;
    case "Manage":
      return flow.intake.interactedToken;
  }
};

/**
 * The workflow an Execution of `source` runs. A confidential one converts
 * the deposit's token first and resumes what its Ledger recorded.
 */
export const workflowInputOf = ({
  flow,
  source,
  subject,
  owner,
}: Readonly<{
  flow: FlowIntake;
  source: ExecutionSource;
  /** The action's yield, and the validators that run it. */
  subject: Readonly<{
    yieldDto: EarnYieldWithProvider;
    validators: ReadonlyArray<EarnValidator>;
  }>;
  owner: WalletScopeKey;
}>): TransactionWorkflowInput => {
  const facts = {
    inputToken: inputTokenOf(flow),
    // Who runs the action, as the workflow passes them on to the wallet.
    providersDetails: resolveYieldSummaryView({
      validators: subject.validators,
      yield: subject.yieldDto,
    }).providers,
    walletScope: owner,
  };
  if (source._tag === "Action") {
    return makeYieldTransactionWorkflowInput({
      ...facts,
      action: source.action,
      previewedAt: source.previewedAt,
    });
  }
  const { ledger, preparation, prepared } = source;
  const chainId =
    preparation._tag === "Encrypt" && preparation.instant
      ? getConfidentialChainId(preparation.yieldDto)
      : null;
  return new ConfidentialTransactionWorkflowInput({
    ...facts,
    conversion: source.conversion,
    finalizeUnwrap: chainId === null ? null : { chainId },
    ledger,
    preparation,
    prepared,
    yieldId: preparation.command.yieldId,
  });
};
