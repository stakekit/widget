/**
 * What a confidential vault's Review prices and its Execution runs (spec
 * §5): the approve and wrap a deposit of the underlying token converts first,
 * priced on Review, and its `Prepare` Handoff, planned when the user confirms
 * so Steps lists every step at once. Copied from the old package's
 * `confidential-plan.ts`.
 */
import { Effect, Ref, Schema } from "effect";
import { Command } from "effect/ui";

import {
  type DirectTransaction,
  getDirectTransactionFallbackGas,
} from "../../../domain/action/direct-transaction.ts";
import { YieldAction } from "../../../domain/earn/action-models.ts";
import {
  type ConfidentialPreparation,
  getConfidentialOperatorGrants,
  getConfidentialPlannedSteps,
} from "../../../domain/earn/confidential-vault.ts";
import { fromBaseUnits } from "../../../domain/finance/base-units.ts";
import { Token } from "../../../domain/token/token.ts";
import {
  type WalletScopeKey,
  WalletScopeKeySchema,
} from "../../../domain/wallet/wallet-scope.ts";
import { EvmRpc } from "../../../services/evm-rpc/evm-rpc.ts";
import { HistoryEntries } from "../../../services/navigation/router.ts";
import { DirectTransactionLedgers } from "../../../services/transaction-workflow/direct-transaction-ledgers.ts";
import type { DirectTransactionLedger } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { ZamaService } from "../../../services/zama/zama-service.ts";
import type { ExecutionSource } from "../model/workflow-input.ts";
import {
  ConfidentialPreparationSchema,
  ExecutionSourceSchema,
} from "./execution-schemas.ts";

/** The Ledger of the Review shown, for its Wallet Scope. */
const reviewLedger = Effect.gen(function* () {
  const history = yield* HistoryEntries;
  const ledgers = yield* DirectTransactionLedgers;
  return (owner: WalletScopeKey) => ledgers.of(history.current(), owner);
});

/**
 * The approve and wrap a confidential deposit of the underlying token needs.
 * Once the wrap was sent it spent what the approvals set, so what the
 * Ledger recorded is resumed without reading the allowance again.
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
 * What the approve and wrap still to send cost, in the gas token: nothing
 * without a conversion; unknown (null) for an Instant Exit, whose finishing
 * withdrawal only exists once its unwrap confirms, or when the gas token is
 * not the chain's native one the node prices fees in.
 */
const estimateConversionGas = (
  rpc: EvmRpc["Service"],
  preparation: ConfidentialPreparation,
  pending: ReadonlyArray<DirectTransaction>,
  gasFeeToken: Token
) =>
  Effect.gen(function* () {
    if (preparation._tag !== "Encrypt") return "0";
    if (preparation.instant) return null;
    if (!preparation.conversion || pending.length === 0) return "0";
    if (gasFeeToken.address !== undefined) return null;
    const fee = yield* rpc.estimateFee({
      chainId: preparation.conversion.chainId,
      from: preparation.command.address,
      transactions: pending.map((transaction, position) => ({
        data: transaction.data,
        fallbackGas: getDirectTransactionFallbackGas(transaction, position),
        to: transaction.to,
      })),
    });
    return fromBaseUnits(fee, gasFeeToken.decimals).toFixed();
  });

/**
 * The approve and wrap a confidential deposit still signs before its action,
 * and their gas as a decimal string (null when it cannot be told).
 */
export const ReviewConversionPlan = Schema.Struct({
  pending: Schema.Array(
    Schema.Literals(["APPROVAL", "RESET_APPROVAL", "WRAP"])
  ),
  gas: Schema.NullOr(Schema.String),
});

/** Leaves `fallback` for Review, whose price is advisory, and logs why. */
const unpriced = <A>(fallback: A) =>
  Effect.catch((cause: unknown) =>
    Effect.logWarning("Review could not price the conversion.").pipe(
      Effect.annotateLogs({ cause }),
      Effect.as(fallback)
    )
  );

/**
 * Plans and prices, for Review, the approve and wrap a confidential deposit
 * of the underlying token still needs: what this Review already sent is
 * left out. A plan or estimate that fails leaves the gas unknown; only a
 * failed plan leaves out the transactions.
 */
export class PlanReviewConversion extends Command.Service<PlanReviewConversion>()(
  "@stakekit/widget/features/yield-transaction-flow/PlanReviewConversion",
  {
    args: {
      preparation: ConfidentialPreparationSchema,
      owner: WalletScopeKeySchema,
      gasFeeToken: Token,
    },
    success: ReviewConversionPlan,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const zama = yield* ZamaService;
      const rpc = yield* EvmRpc;
      const ledgerOf = yield* reviewLedger;
      return ({ preparation, owner, gasFeeToken }) =>
        Effect.gen(function* () {
          const ledger = ledgerOf(owner);
          const sent = yield* Ref.get(ledger);
          const pending = (yield* planConversion(
            zama,
            ledger,
            preparation
          )).filter(({ id }) => !sent.has(id));
          return {
            pending: pending.map(({ type }) => type),
            gas: yield* estimateConversionGas(
              rpc,
              preparation,
              pending,
              gasFeeToken
            ).pipe(unpriced(null)),
          };
        }).pipe(unpriced({ pending: [], gas: null }));
    })
  );
}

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
  "@stakekit/widget/features/yield-transaction-flow/PlanConfidentialHandoff",
  {
    args: {
      preparation: ConfidentialPreparationSchema,
      prepared: Schema.NullOr(Schema.toType(YieldAction)),
      owner: WalletScopeKeySchema,
    },
    success: ExecutionSourceSchema,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const zama = yield* ZamaService;
      const ledgerOf = yield* reviewLedger;
      return ({ preparation, prepared, owner }) =>
        Effect.gen(function* () {
          const ledger = ledgerOf(owner);
          return {
            _tag: "Prepare",
            conversion: yield* planConversion(zama, ledger, preparation),
            ledger,
            preparation,
            prepared,
            plannedStepTypes: yield* readPlannedSteps(zama, preparation),
          } satisfies ExecutionSource;
        });
    })
  );
}
