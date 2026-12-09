/**
 * What a confidential vault's Execution runs (spec §5): its `Prepare`
 * Handoff, planned when the user confirms so Steps lists every step at
 * once. Copied from the old package's `confidential-plan.ts`.
 */
import { Effect, Ref, Schema } from "effect";
import { Command } from "effect/ui";

import { YieldAction } from "#legacy/domain/earn/action-models.ts";
import {
  type ConfidentialPreparation,
  getConfidentialOperatorGrants,
  getConfidentialPlannedSteps,
} from "#legacy/domain/earn/confidential-vault.ts";
import type { DirectTransactionLedger } from "#legacy/services/transaction-workflow/transaction-workflow-model.ts";
import { ZamaService } from "#legacy/services/zama/zama-service.ts";

import type { ExecutionSource } from "../model/workflow-input.ts";
import { ExecutionSourceSchema, LedgerSchema } from "./execution-schemas.ts";

const PreparationSchema = Schema.declare(
  (value: unknown): value is ConfidentialPreparation =>
    typeof value === "object" && value !== null && "_tag" in value
);

/**
 * The approve and wrap a confidential deposit of the underlying token needs.
 * Once the wrap was sent it spent what the approvals set, so what the
 * Session's ledger recorded is resumed without reading the allowance again.
 */
const planConversion = (
  zama: ZamaService["Service"],
  ledger: DirectTransactionLedger,
  preparation: ConfidentialPreparation
) =>
  Effect.gen(function* () {
    if (preparation._tag !== "Encrypt" || !preparation.conversion) return [];
    const sent = [...(yield* Ref.get(ledger)).values()].map(
      ({ transaction }) => transaction
    );
    if (sent.some(({ type }) => type === "WRAP")) return sent;
    return yield* zama.planConversion({
      amount: preparation.amount,
      conversion: preparation.conversion,
      network: preparation.yieldDto.network,
      owner: preparation.command.address,
    });
  });

/**
 * The Planned Steps Steps lists until the prepared action returns them. A
 * private exit's operator grants are read when the user confirms, as the API
 * reads them when it builds the action.
 */
const readPlannedSteps = (
  zama: ZamaService["Service"],
  preparation: ConfidentialPreparation
) =>
  Effect.gen(function* () {
    const operators = getConfidentialOperatorGrants(preparation);
    const missingOperatorGrants = operators
      ? yield* zama.countMissingOperatorGrants({
          ...operators,
          owner: preparation.command.address,
        })
      : 0;
    return getConfidentialPlannedSteps(preparation, { missingOperatorGrants });
  });

/** Plans a confidential vault's `Prepare` Handoff, with the action Review prepared. */
export class PlanConfidentialHandoff extends Command.Service<PlanConfidentialHandoff>()(
  "@stakekit/widget-next/features/yield-transaction-flow/PlanConfidentialHandoff",
  {
    args: {
      preparation: PreparationSchema,
      prepared: Schema.NullOr(Schema.toType(YieldAction)),
      ledger: LedgerSchema,
    },
    success: ExecutionSourceSchema,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ZamaService,
      (zama) =>
        ({ preparation, prepared, ledger }) =>
          Effect.gen(function* () {
            return {
              _tag: "Prepare",
              conversion: yield* planConversion(zama, ledger, preparation),
              preparation,
              prepared,
              plannedStepTypes: yield* readPlannedSteps(zama, preparation),
            } satisfies ExecutionSource;
          })
    )
  );
}
