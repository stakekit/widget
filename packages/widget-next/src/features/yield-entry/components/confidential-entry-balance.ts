import { Effect, Schema } from "effect";
import { Command } from "effect/ui";

import { ConfidentialTokenBalanceKey } from "../../../domain/earn/confidential-balance.ts";
import { WalletAddress } from "../../../domain/identity/identifiers.ts";
import { Token } from "../../../domain/token/token.ts";
import { EvmChainIds } from "../../../domain/wallet/chain-ids.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { RevealedBalances } from "../../../services/zama/revealed-balances.ts";
import { ZamaService } from "../../../services/zama/zama-service.ts";
import type { AmountPanelBalance } from "../../../ui/index.ts";

/**
 * Reveals the owner's balance of a confidential entry token, which only the
 * owner can decrypt, or forgets it again (`chainId: null`). Hiding
 * interrupts a reveal still running. Succeeds with whether it revealed; the
 * balance itself arrives through the `RevealedValues` query.
 */
export class ConfidentialEntryBalance extends Command.Service<ConfidentialEntryBalance>()(
  "@stakekit/widget-next/features/yield-entry/ConfidentialEntryBalance",
  {
    args: {
      owner: WalletAddress,
      token: Token,
      /** The chain to decrypt on; null hides the balance again. */
      chainId: Schema.NullOr(
        Schema.Literals([EvmChainIds.Ethereum, EvmChainIds.EthereumSepolia])
      ),
    },
    success: Schema.Boolean,
    mode: "switch",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const zama = yield* ZamaService;
      const values = yield* RevealedBalances;
      return ({ owner, token, chainId }) =>
        chainId === null
          ? values
              .forgetTokenBalance(
                new ConfidentialTokenBalanceKey({ owner, token })
              )
              .pipe(Effect.as(false))
          : zama.revealTokenBalance({ chainId, owner, token }).pipe(
              Effect.as(true),
              Effect.orElseSucceed(() => false)
            );
    })
  );
}

/** Where revealing a confidential entry token's balance stands. */
export const EntryBalanceReveal = Schema.Literals([
  "idle",
  "revealing",
  "failed",
]);
export type EntryBalanceReveal = typeof EntryBalanceReveal.Type;

/**
 * The amount panel's balance for an entry token: a confidential balance
 * shows masked, with a chip revealing it, until its owner revealed it; then
 * it shows with a chip hiding it again. `shown` is the balance as any other
 * token's shows; null shows none.
 */
export const confidentialEntryBalance = <M>({
  hidden,
  onHide,
  onReveal,
  reveal,
  revealed,
  shown,
  symbol,
  translator: { t },
}: Readonly<{
  /** The owner has not revealed the confidential balance yet. */
  hidden: boolean;
  /** The owner revealed it, and may hide it again. */
  revealed: boolean;
  reveal: EntryBalanceReveal;
  onReveal: NoInfer<M>;
  onHide: NoInfer<M>;
  shown: AmountPanelBalance<M> | null;
  symbol: string;
  translator: Translator;
}>): AmountPanelBalance<M> | null => {
  if (hidden) {
    const labels = {
      idle: t("shared.confidential.reveal_short"),
      revealing: t("shared.confidential.revealing"),
      failed: t("shared.confidential.retry"),
    } as const;
    return {
      short: t("shared.confidential.masked_amount", { symbol }),
      action: {
        label: labels[reveal],
        onPress: onReveal,
        disabled: reveal === "revealing",
      },
    };
  }
  if (shown === null) return null;
  return revealed
    ? {
        ...shown,
        action: { label: t("shared.confidential.hide_short"), onPress: onHide },
      }
    : shown;
};
