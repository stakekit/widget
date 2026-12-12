import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  getKycProviderName,
  isKycGateBlocking,
  type KycStatus,
  mapKycStatusToGate,
} from "../../../domain/earn/kyc.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../domain/identity/identifiers.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";

export type KycStatusResult = AsyncResult.AsyncResult<KycStatus, ApiReadError>;

/** The caller supplies an address only for an operation subject to KYC. */
export type KycSubject = Readonly<{
  address: WalletAddress | null;
  yieldDto: EarnYieldWithProvider | null;
}>;

export const kycStatusArgs = ({ address, yieldDto }: KycSubject) =>
  address && yieldDto?.mechanics.requirements?.kycRequired === true
    ? { address, yieldId: yieldDto.id }
    : undefined;

export const KycNoticeProps = Schema.Struct({
  address: WalletAddress,
  yieldId: YieldId,
  state: Schema.Literals([
    "checking",
    "start_kyc",
    "pending",
    "rejected",
    "unknown",
  ]),
  providerName: Schema.NullOr(Schema.String),
  url: Schema.NullOr(Schema.String),
  embedded: Schema.Boolean,
});

/** The KYC gate of a yield, as an entry or a Review shows it. */
export type YieldKycGate = Readonly<{
  notice: typeof KycNoticeProps.Type | null;
  /** The action waits for the wallet's status, or the status blocks it. */
  blocking: boolean;
  /** The status is loading or refreshing. */
  checking: boolean;
  /** No status read yet. */
  loading: boolean;
}>;

const passed: YieldKycGate = {
  notice: null,
  blocking: false,
  checking: false,
  loading: false,
};

/** A failed refresh keeps the wallet's last status. Only a failure with no
 * previous value leaves the status unknown. */
export const yieldKycGate = (
  subject: KycSubject,
  result: KycStatusResult | undefined
): YieldKycGate => {
  const args = kycStatusArgs(subject);
  if (!args) return passed;

  const { yieldDto } = subject;
  const status = result ? Option.getOrNull(AsyncResult.value(result)) : null;
  const gate = mapKycStatusToGate({ status, yieldDto });
  const loading = !result || AsyncResult.isInitial(result);
  const checking = loading || result.waiting;
  const state = checking ? "checking" : gate.state;
  if (state === "pass") return passed;
  return {
    notice: {
      ...args,
      state,
      providerName: getKycProviderName(yieldDto),
      url: gate.state === "pass" ? null : (gate.kycUrl ?? null),
      embedded: gate.state !== "pass" && gate.iframeAllowed === true,
    },
    blocking: loading || isKycGateBlocking(gate),
    checking,
    loading,
  };
};
