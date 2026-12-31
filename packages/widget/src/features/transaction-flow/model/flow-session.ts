/** One attempt, from Review through the Execution shown on Steps and Complete. */
import { Schema } from "effect";

import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import { isHostExternalProvider } from "../../../services/wallet/external-provider-connector-id.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";

export type FlowPage = "Review" | "Steps" | "Complete";

/** A host's External Provider doesn't identify the wallet being asked. */
export const signingWallet = ({ connector }: NormalizedWalletState) => {
  if (connector === null || isHostExternalProvider(connector)) return null;
  return {
    name: connector.name,
    logo: typeof connector.icon === "string" ? connector.icon : undefined,
  };
};

/** The id keys the Execution. Only arrival on Steps turns a Handoff Running. */
export const Handoff = Schema.Struct({
  _tag: Schema.Literals(["Waiting", "Running"]),
  id: Schema.Number,
});

export type FlowSession<Intake, Source> = Readonly<{
  intake: Intake | null;
  handoff: typeof Handoff.Type | null;
  nextHandoff: number;
  /** What was handed off; outlives the Handoff, for a page drawing its exit. */
  source: Source | null;
  state: TransactionExecution | null;
}>;

export const initialSession = {
  intake: null,
  handoff: null,
  nextHandoff: 0,
  source: null,
  state: null,
} as const;

/**
 * Review starts clean even after Back, but never reuses an Execution id.
 * Steps and Complete carry no intake: arriving without what they need leaves.
 */
export const arriveAt = <Intake, Source>(
  { intake, handoff, source, state }: FlowSession<Intake, Source>,
  page: FlowPage,
  review: Intake | null,
  finished: (state: TransactionExecution) => boolean
) => {
  switch (page) {
    case "Review":
      return {
        intake: review,
        handoff: null,
        source: null,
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
        source,
        state,
        leave: handoff === null,
      };
    case "Complete":
      return {
        intake,
        handoff,
        source,
        state,
        leave:
          handoff?._tag !== "Running" || state === null || !finished(state),
      };
  }
};
