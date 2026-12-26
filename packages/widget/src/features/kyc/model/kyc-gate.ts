import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  getKycProviderName,
  type KycStatus,
  mapKycStatusToGate,
} from "../../../domain/earn/kyc.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../domain/identity/identifiers.ts";
import { isWalletNetwork } from "../../../domain/wallet/network.ts";
import {
  type ApiReadError,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";

export type KycStatusResult = AsyncResult.AsyncResult<KycStatus, ApiReadError>;

/** The caller supplies an address only for an operation subject to KYC. */
export type KycSubject = Readonly<{
  address: WalletAddress | null;
  yieldDto: EarnYieldWithProvider | null;
}>;

/** The status query's args: one entry per wallet and yield, whatever the EVM
 * address's casing. An opened verification is remembered by the same ones. */
export const kycStatusArgs = ({ address, yieldDto }: KycSubject) => {
  if (!address || yieldDto?.mechanics.requirements?.kycRequired !== true) {
    return undefined;
  }
  const { id: yieldId, network } = yieldDto;
  return {
    address: isWalletNetwork(network)
      ? walletScopeOwnerArgs({ address, network }).address
      : address,
    yieldId,
  };
};

export const KycNoticeProps = Schema.Struct({
  address: WalletAddress,
  yieldId: YieldId,
  /** Where the last read left the wallet; null before the first. */
  state: Schema.NullOr(
    Schema.Literals(["start_kyc", "pending", "rejected", "unknown"])
  ),
  /** The status is loading or refreshing. */
  checking: Schema.Boolean,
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
  // An approved wallet read again in the background isn't told.
  if (gate.state === "pass") return { ...passed, checking };
  return {
    notice: {
      ...args,
      state: loading ? null : gate.state,
      checking,
      providerName: getKycProviderName(yieldDto),
      url: gate.kycUrl ?? null,
      embedded: gate.iframeAllowed === true,
    },
    blocking: true,
    checking,
    loading,
  };
};
