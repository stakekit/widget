/** One attempt, from Review through the Execution shown on Steps and Complete. */
import { Schema } from "effect";

import type { TransactionWorkflowState } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { isHostExternalProvider } from "../../../services/wallet/external-provider-connector-id.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";

export type FlowPage = "Review" | "Steps" | "Complete" | "Outside";

/** A host's External Provider doesn't identify the wallet being asked. */
export const signingWallet = ({ connector }: NormalizedWalletState) => {
  if (connector === null || isHostExternalProvider(connector)) return null;
  return {
    name: connector.name,
    logo: typeof connector.icon === "string" ? connector.icon : undefined,
  };
};

/** The id keys the Execution. Only arrival on Steps turns a Handoff Running. */
export const Handoff = <Source extends Schema.Top>(source: Source) =>
  Schema.Struct({
    _tag: Schema.Literals(["Waiting", "Running"]),
    id: Schema.Number,
    source,
  });

export type FlowSession<Intake, Source> = Readonly<{
  intake: Intake | null;
  handoff: Readonly<{
    _tag: "Waiting" | "Running";
    id: number;
    source: Source;
  }> | null;
  nextHandoff: number;
  state: TransactionWorkflowState | null;
}>;

export const initialSession = {
  intake: null,
  handoff: null,
  nextHandoff: 0,
  state: null,
} as const;

/**
 * Review starts clean even after Back, but never reuses an Execution id.
 * Steps and Complete carry no intake: arriving without what they need leaves.
 */
export const arriveAt = <Intake, Source>(
  { intake, handoff, state }: FlowSession<Intake, Source>,
  page: FlowPage,
  review: Intake | null,
  finished: (state: TransactionWorkflowState) => boolean
) => {
  switch (page) {
    case "Review":
      return {
        intake: review,
        handoff: null,
        state: null,
        leave: review === null,
      };
    case "Steps":
      return {
        intake,
        handoff:
          handoff?._tag === "Waiting"
            ? { ...handoff, _tag: "Running" as const }
            : handoff,
        state,
        leave: handoff === null,
      };
    case "Complete":
      return {
        intake,
        handoff,
        state,
        leave:
          handoff?._tag !== "Running" || state === null || !finished(state),
      };
    case "Outside":
      return { intake, handoff, state, leave: false };
  }
};
