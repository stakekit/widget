import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  isKycGateBlocking,
  type KycGate,
  type KycStatus,
  mapKycStatusToGate,
} from "../../../domain/earn/kyc.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";

/** The KYC gate of a yield, as an entry or a Review shows it. */
export type YieldKycGate = Readonly<{
  gate: KycGate;
  /** The action waits for the wallet's status, or the status blocks it. */
  blocking: boolean;
  /** The status is loading or refreshing. */
  checking: boolean;
  /** No status read yet. */
  loading: boolean;
}>;

/**
 * Whether the connected wallet may act on a yield that requires KYC: the
 * status is read only for such a yield with a wallet (`enabled`); a failed
 * refresh keeps the last status, and only a failure with none read leaves
 * it unknown.
 */
export const yieldKycGate = <E>({
  enabled,
  result,
  yieldDto,
}: {
  readonly enabled: boolean;
  readonly result: AsyncResult.AsyncResult<KycStatus, E> | undefined;
  readonly yieldDto: EarnYieldWithProvider | null;
}): YieldKycGate => {
  if (!enabled || result === undefined) {
    return {
      gate: { state: "pass" },
      blocking: enabled,
      checking: enabled,
      loading: enabled,
    };
  }
  const status = AsyncResult.value(result).pipe(Option.getOrNull);
  const gate = mapKycStatusToGate({ status, yieldDto });
  const loading = AsyncResult.isInitial(result);
  return {
    gate,
    blocking: loading || isKycGateBlocking(gate),
    checking: loading || result.waiting,
    loading,
  };
};
