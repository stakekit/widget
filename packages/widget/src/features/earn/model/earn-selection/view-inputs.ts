import { AsyncResult } from "effect/reactivity";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type {
  EligibleValidator,
  ValidatorPolicy,
} from "../../../../domain/earn/validator-policy.ts";
import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import type { Network } from "../../../../domain/network/network.ts";
import type {
  EarnCatalogError,
  EarnTokenOption,
  WalletHoldings,
} from "./types.ts";

export type EarnResourceResult<A> = AsyncResult.AsyncResult<
  A,
  EarnCatalogError
>;

type InitialViewObservations = {
  readonly network: Network | null;
  readonly positions: EarnResourceResult<WalletHoldings>;
};

export type CategoryObservation =
  | Readonly<{ readonly _tag: "disabled" }>
  | Readonly<{
      readonly _tag: "enabled";
      readonly catalogs: ReadonlyArray<{
        readonly category: YieldCategory;
        readonly result: EarnResourceResult<ReadonlyArray<EarnTokenOption>>;
      }>;
    }>;

export type ValidatorObservation =
  | Readonly<{ readonly _tag: "disabled" }>
  | Readonly<{
      readonly _tag: "enabled";
      readonly complete: boolean;
      /** Whether `options` holds every preferred validator, whatever else is missing. */
      readonly preferredComplete: boolean;
      readonly options: ReadonlyArray<EligibleValidator>;
      /** Directory lookup for a requested validator missing from `options`; null when not needed. */
      readonly requested: EarnResourceResult<EligibleValidator | null> | null;
      readonly result: EarnResourceResult<ReadonlyArray<EligibleValidator>>;
      readonly policy: ValidatorPolicy;
    }>;

/**
 * Where the Earn Catalog stands on the user's choice. Only settled reads
 * without it say it left: while one loads or after one failed, what is missing
 * says nothing.
 */
type ChoiceListing = "listed" | "left" | "loading" | "failed";

export const choiceListing = (
  listed: boolean,
  reads: ReadonlyArray<EarnResourceResult<unknown>>
): ChoiceListing => {
  if (listed) return "listed";
  if (reads.some((read) => read.waiting || AsyncResult.isInitial(read))) {
    return "loading";
  }
  return reads.some(AsyncResult.isFailure) ? "failed" : "left";
};

export type EarnViewObservations = Readonly<{
  /** The token catalog on the chosen token and yield; null without them. */
  readonly choice: ChoiceListing | null;
  readonly category: CategoryObservation;
  readonly initial: InitialViewObservations;
  /**
   * The yields of every funded token, read only when the token picked for
   * the user has no yield they can reach; null otherwise.
   */
  readonly reachableDefaultYields: EarnResourceResult<
    ReadonlyArray<EarnYieldWithProvider>
  > | null;
  readonly tokenOptions: EarnResourceResult<ReadonlyArray<EarnTokenOption>>;
  readonly validators: ValidatorObservation;
  /** The wider directory `yieldCatalog` stands in for while it loads; null otherwise. */
  readonly widerYieldCatalog: EarnResourceResult<
    ReadonlyArray<EarnYieldWithProvider>
  > | null;
  readonly yieldCatalog: EarnResourceResult<
    ReadonlyArray<EarnYieldWithProvider>
  >;
}>;

export const disabledValidatorsViewResource = {
  enabled: false,
  items: [],
  key: null,
} as const;
