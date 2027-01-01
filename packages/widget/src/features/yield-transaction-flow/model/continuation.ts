/**
 * The Yield Action Continuation (GLOSSARY): an action the wallet started
 * that waits for its next transaction, continued from Activity. Its Review
 * is the action's receipt, so nothing is previewed: Confirm hands off the
 * action itself. Its Steps and Complete read as the action's intent does.
 */
import type BigNumber from "bignumber.js";
import { Equal, Predicate, Schema, Struct } from "effect";
import { toLowerCase } from "effect/String";
import type { TFunction } from "i18next";

import {
  findYieldToken,
  getActionInputToken,
} from "../../../domain/action/rules.ts";
import {
  YieldAction,
  YieldPendingActionType,
} from "../../../domain/earn/action-models.ts";
import {
  getConfidentialActionBatchSide,
  getConfidentialActionKind,
} from "../../../domain/earn/confidential.ts";
import { EarnValidator } from "../../../domain/earn/validator.ts";
import { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  isUnstakeYieldType,
} from "../../../domain/earn/yield.ts";
import {
  equalTokens,
  type Token,
  tokenString,
} from "../../../domain/token/token.ts";
import {
  type WalletScopeKey,
  WalletScopeKeySchema,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import { held } from "../../../shared/effect/held-schema.ts";
import { sentenceCaseEnumValue } from "../../../shared/lib/formatters.ts";
import { getYieldTypeLabels } from "../../yield-presentation/index.ts";
import { intakeOwner, YieldFlowIntake } from "./review.ts";

/**
 * What Activity hands the flow to continue: the action, the yield and the
 * validators it names, as Activity read them, and the Wallet Scope it is
 * the wallet's in.
 */
export type ContinuationIntake = Readonly<{
  action: YieldAction;
  yieldDto: EarnYieldWithProvider;
  validators: ReadonlyArray<EarnValidator>;
  owner: WalletScopeKey;
}>;

/**
 * Held values, checked by shape only, as Activity read them; shown as the
 * action, yield, validators and Wallet Scope.
 */
export const ContinuationIntake = held(
  "ContinuationIntake",
  (value: unknown): value is ContinuationIntake =>
    Predicate.isObjectOrArray(value) &&
    "action" in value &&
    "yieldDto" in value &&
    "validators" in value &&
    "owner" in value,
  Schema.Struct({
    action: Schema.toType(YieldAction),
    yieldDto: Schema.toType(EarnYieldWithProvider),
    validators: Schema.Array(Schema.toType(EarnValidator)),
    owner: WalletScopeKeySchema,
  })
);

/**
 * What a Yield flow's Session holds: a Review's intake, or an action
 * continued from Activity.
 */
export const FlowIntake = Schema.Union([
  YieldFlowIntake,
  Schema.TaggedStruct("Continue", { intake: ContinuationIntake }),
]);
export type FlowIntake = typeof FlowIntake.Type;

export type ContinueFlow = Extract<FlowIntake, { _tag: "Continue" }>;

/** The Wallet Scope Owner the flow's action is for. */
export const flowOwner = (flow: FlowIntake): WalletScopeOwner =>
  flow._tag === "Continue" ? flow.intake.owner : intakeOwner(flow);

/**
 * What confirming the flow does. A pending action's amount and passthrough
 * are left out: both can move with its balance, as a claim's do while its
 * rewards accrue.
 */
const flowAction = (flow: FlowIntake) => {
  switch (flow._tag) {
    case "Enter":
    case "Exit":
      return flow.intake.request;
    case "Manage": {
      const { balanceType, interactedToken, request, validatorAddresses } =
        flow.intake;
      return {
        ...Struct.pick(request, ["action", "address", "yieldId"]),
        arguments:
          request.arguments && Struct.omit(request.arguments, ["amount"]),
        balanceType,
        token: tokenString(interactedToken),
        validatorAddresses,
      };
    }
    case "Continue":
      return flow.intake.action.id;
  }
};

/** Whether confirming either does the same, whatever figures they show. */
export const sameFlowAction = (one: FlowIntake, other: FlowIntake): boolean =>
  one._tag === other._tag && Equal.equals(flowAction(one), flowAction(other));

/** What the flow's action does: enter, exit or act on a balance. */
export const flowIntent = (flow: FlowIntake): YieldAction["intent"] => {
  switch (flow._tag) {
    case "Enter":
      return "enter";
    case "Exit":
      return "exit";
    case "Manage":
      return "manage";
    case "Continue":
      return flow.intake.action.intent;
  }
};

/** The intake tag a flow's Steps and Complete are reported as. */
export const trackedTag = (flow: FlowIntake): YieldFlowIntake["_tag"] => {
  switch (flowIntent(flow)) {
    case "enter":
      return "Enter";
    case "exit":
      return "Exit";
    case "manage":
      return "Manage";
  }
};

const isPendingAction = Schema.is(YieldPendingActionType);

/** The pending action a continued action of a balance is; null for any other. */
export const continuedPendingAction = (
  action: YieldAction
): YieldPendingActionType | null =>
  action.intent === "manage" && isPendingAction(action.type)
    ? action.type
    : null;

/** The token the continued action puts in or moves. */
export const continuationInputToken = ({
  action,
  yieldDto,
}: ContinuationIntake): Token =>
  getActionInputToken({ actionDto: action, yieldDto }) ?? yieldDto.token;

/**
 * The action's amount: hidden when the API holds only its encrypted one, null
 * when the action names none.
 */
const continuationAmount = ({
  amount,
  encryptedAmount,
}: YieldAction): BigNumber | "hidden" | null =>
  amount ?? (encryptedAmount ? "hidden" : null);

/** The action's amount and token, as Steps head with them. */
export const continuationSubject = (intake: ContinuationIntake) => ({
  amount: continuationAmount(intake.action),
  token: continuationInputToken(intake),
});

/**
 * What the continued action is called: an entry by its yield's type, an
 * exit as Unstake or Withdraw, a pending action as the position's button
 * names it. The action carries no balance: of the label contexts, only a
 * confidential payout follows from the action itself.
 */
export const continuationTitle = (
  t: TFunction,
  { action, yieldDto }: ContinuationIntake
) => {
  const pendingType = continuedPendingAction(action);
  switch (action.intent) {
    case "enter":
      return getYieldTypeLabels(yieldDto, t).review;
    case "exit":
      return isUnstakeYieldType(getExtendedYieldType(yieldDto))
        ? t("position_details.unstake")
        : t("position_details.withdraw");
    case "manage":
      return pendingType === null
        ? sentenceCaseEnumValue(action.type)
        : t(
            `position_details.pending_action_button.${toLowerCase(pendingType)}` as const,
            getConfidentialActionKind(yieldDto, action) === "instantExitPayout"
              ? { context: "instant_withdrawal" }
              : {}
          );
  }
};

/**
 * What Complete reports of a continued action: its amount in the token it
 * put in or moved, the token an exit pays out in when it is another, and
 * the confidential batch it joined, if any.
 */
export const continuationCompletion = (intake: ContinuationIntake) => {
  const { action, yieldDto } = intake;
  const inputToken = continuationInputToken(intake);
  const outputToken = action.rawArguments?.outputToken;
  const payoutToken =
    action.intent === "exit" && outputToken
      ? findYieldToken(yieldDto, outputToken)
      : undefined;
  return {
    amount: continuationAmount(action),
    inputToken,
    receiveToken:
      payoutToken && !equalTokens(payoutToken, inputToken) ? payoutToken : null,
    batchSide: getConfidentialActionBatchSide(yieldDto, action),
  };
};
