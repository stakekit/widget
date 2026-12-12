import type { Html } from "effect/ui/html";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import type { YieldKycGate } from "../../kyc/index.ts";
import { KycGate } from "../../kyc/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import { type tokenLogo } from "../../widget-instance/index.ts";
import { YieldImpact } from "../../yield-summary/views.ts";
import type { PositionActionFacts } from "./position-details-source.ts";

export type AmountView = Readonly<{
  translator: Translator;
  configuration: Parameters<typeof tokenLogo>[0] &
    Readonly<{ hideGasFee: boolean; disableResizingInputFontSize: boolean }>;
  integration: EarnYieldWithProvider;
  position: Pick<
    PositionActionFacts,
    "balancesByType" | "impact" | "campaign" | "rate" | "now"
  >;
  ctaVariant: "primary" | "secondary";
  notice: YieldKycGate["notice"];
}>;

/** The connected wallet's address and additional addresses; null without. */
export const connectedWallet = (wallet: WalletShare) => {
  const { connection } = wallet;
  return wallet.ready && connection.status === "connected" && connection.address
    ? {
        address: connection.address,
        additionalAddresses: connection.additionalAddresses,
        network: connection.network,
      }
    : null;
};

export const positionKyc = KycGate(
  (current: {
    readonly props: {
      readonly position: Pick<PositionActionFacts, "integration">;
    };
    readonly reads: { readonly wallet: WalletShare };
  }) => ({
    address: connectedWallet(current.reads.wallet)?.address ?? null,
    yieldDto: current.props.position.integration,
  })
);

/** Both forms project the same active balance, never a stale estimate. */
export const positionImpact = <M>(
  h: Html.H<M>,
  { position, translator }: AmountView,
  input: Pick<
    Parameters<typeof YieldImpact>[1],
    "action" | "amount" | "token" | "yieldDto"
  >
) => {
  const balances = position.balancesByType;
  if (!balances || position.impact === "unavailable") return null;
  return YieldImpact(h, {
    ...input,
    amount: position.impact === "refreshing" ? null : input.amount,
    balances: balances.get("active") ?? [],
    translator,
  });
};
