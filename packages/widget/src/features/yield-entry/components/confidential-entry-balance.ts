import { Effect, Predicate, Schema } from "effect";
import { Command } from "effect/ui";

import { ConfidentialTokenBalanceKey } from "../../../domain/earn/confidential-balance.ts";
import type { ConfidentialChainId } from "../../../domain/earn/confidential.ts";
import { WalletAddress } from "../../../domain/identity/identifiers.ts";
import { Token } from "../../../domain/token/token.ts";
import { EvmChainIds } from "../../../domain/wallet/chain-ids.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { RevealedBalances } from "../../../services/zama/revealed-balances.ts";
import {
  isAccountChange,
  ZamaService,
} from "../../../services/zama/zama-service.ts";
import type { AmountPanelBalance } from "../../../ui/index.ts";
import type { EntryBalanceReveal } from "../model/confidential-token-balance.ts";

/**
 * Reveals the owner's balance of a confidential entry token, which only the
 * owner can decrypt, or forgets it again (`chainId: null`). Hiding
 * interrupts a reveal still running. Declining the permit isn't an error, nor
 * is the wallet changing account meanwhile, which leaves the balance hidden.
 * The balance itself arrives through the `RevealedValues` query.
 */
export class ConfidentialEntryBalance extends Command.Service<ConfidentialEntryBalance>()(
  "@stakekit/widget/features/yield-entry/ConfidentialEntryBalance",
  {
    args: {
      owner: WalletAddress,
      token: Token,
      /** The chain to decrypt on; null hides the balance again. */
      chainId: Schema.NullOr(
        Schema.Literals([EvmChainIds.Ethereum, EvmChainIds.EthereumSepolia])
      ),
    },
    success: Schema.Literals(["hidden", "revealed", "declined", "failed"]),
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
              .pipe(Effect.as("hidden" as const))
          : zama.revealTokenBalance({ chainId, owner, token }).pipe(
              Effect.as("revealed" as const),
              Effect.catchIf(isAccountChange, () =>
                Effect.succeed("hidden" as const)
              ),
              Effect.match({
                onSuccess: (outcome) => outcome,
                onFailure: ({ cause }) =>
                  Predicate.isTagged(cause, "WalletRequestCancelledError")
                    ? ("declined" as const)
                    : ("failed" as const),
              })
            );
    })
  );
}

/** Offer Retry after either a declined permit or a failed decryption. */
export const changeEntryBalance = <M>(
  target: Readonly<{
    owner: WalletAddress;
    token: Token;
    chainId: ConfidentialChainId;
  }> | null,
  hide: boolean,
  ended: (reveal: EntryBalanceReveal) => M
) => {
  if (!target) return null;
  const reveal: EntryBalanceReveal = hide ? "idle" : "revealing";
  return {
    reveal,
    command: ConfidentialEntryBalance.make({
      ...target,
      chainId: hide ? null : target.chainId,
    }).pipe(
      Command.map((result) =>
        ended(result === "failed" || result === "declined" ? "failed" : "idle")
      )
    ),
  };
};

/**
 * The amount panel's balance for an entry token: a confidential balance
 * shows masked, with a chip revealing it, until its owner revealed it; then
 * it shows with a chip hiding it again. `shown` is the balance as any other
 * token's shows; null shows none.
 */
export const confidentialEntryBalance = <M>({
  canReveal,
  hidden,
  onHide,
  onReveal,
  reveal,
  revealed,
  shown,
  symbol,
  translator: { t },
}: Readonly<{
  canReveal: boolean;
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
        disabled: !canReveal || reveal === "revealing",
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
