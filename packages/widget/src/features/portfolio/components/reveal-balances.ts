import { Effect, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { Command, type View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import {
  type ConfidentialRevealPosition,
  getConfidentialRevealRequests,
  isRevealedConfidentialBalance,
} from "../../../domain/earn/confidential-balance.ts";
import { WalletScopeKeySchema } from "../../../domain/wallet/wallet-scope.ts";
import {
  hideConfidentialPositions,
  revealConfidentialPositions,
} from "../../../services/zama/confidential-positions.ts";
import { RevealedBalances } from "../../../services/zama/revealed-balances.ts";
import { ZamaService } from "../../../services/zama/zama-service.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { Box, Button, Stack, Text } from "../../../ui/index.ts";
import type { PositionsSources } from "./positions-source.ts";

/** Where revealing the balances stands, in the page's Model. */
export const RevealState = Schema.Literals(["idle", "revealing", "failed"]);
export type RevealState = typeof RevealState.Type;

const RevealPositions = opaque(
  "ConfidentialRevealPositions",
  (value: unknown): value is ReadonlyArray<ConfidentialRevealPosition> =>
    Array.isArray(value)
);

/** How revealing or hiding the balances ended. */
export const RevealOutcome = Schema.Literals(["revealed", "failed", "hidden"]);

/**
 * Reveals every hidden confidential balance of the Wallet Scope, or hides
 * them all again (`reveal: null`). Hiding interrupts a reveal still
 * running, which would add back what Hide forgets.
 */
export class ConfidentialBalances extends Command.Service<ConfidentialBalances>()(
  "@stakekit/widget/features/portfolio/ConfidentialBalances",
  {
    args: {
      scope: WalletScopeKeySchema,
      reveal: Schema.NullOr(RevealPositions),
    },
    success: RevealOutcome,
    mode: "switch",
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      Effect.context<ZamaService | RevealedBalances | Reactivity.Reactivity>(),
      (services) =>
        ({ scope, reveal }) =>
          reveal === null
            ? hideConfidentialPositions(scope).pipe(
                Effect.as("hidden" as const),
                Effect.provide(services)
              )
            : revealConfidentialPositions(scope, reveal).pipe(
                Effect.as("revealed" as const),
                Effect.orElseSucceed(() => "failed" as const),
                Effect.provide(services)
              )
    )
  );
}

/** The positions to reveal: each with its Yield, once loaded. */
export const revealPositions = (
  sources: PositionsSources
): ReadonlyArray<ConfidentialRevealPosition> => {
  const positions = AsyncResult.getOrElse(sources.earn, () => []);
  const yields = AsyncResult.getOrElse(sources.yields, () => new Map());
  return positions.flatMap((position) => {
    const yieldDto = yields.get(position.integrationId);
    return yieldDto
      ? [{ balances: position.balancesWithAmount, yieldDto }]
      : [];
  });
};

/** Which of Reveal and Hide the positions offer: Reveal, if it finds any. */
const revealControls = (sources: PositionsSources) => ({
  canHide: AsyncResult.getOrElse(sources.earn, () => []).some((position) =>
    position.balancesWithAmount.some(isRevealedConfidentialBalance)
  ),
  canReveal: getConfidentialRevealRequests(revealPositions(sources)).length > 0,
});

/**
 * A positions list header row that ends with the control revealing or hiding
 * every confidential position balance, the reveal's failure under the row.
 * Without a leading or trailing part, it shows only while there is something
 * to reveal or hide.
 */
export const RevealBalancesHeader = <M>(
  h: Html.H<M>,
  {
    t,
    sources,
    reveal,
    leading,
    trailing,
    onReveal,
    onHide,
  }: Readonly<{
    t: TFunction;
    sources: PositionsSources;
    reveal: RevealState;
    /** The row's start, such as the list title. */
    leading?: View.Input<M> | undefined;
    /** What sits just before the control, such as the position count. */
    trailing?: View.Input<M> | undefined;
    onReveal: M;
    onHide: M;
  }>
) => {
  const { canHide, canReveal } = revealControls(sources);
  const hasLeading = leading !== undefined && leading !== null;
  const hasTrailing = trailing !== undefined && trailing !== null;
  if (!hasLeading && !hasTrailing && !canReveal && !canHide) return null;

  return Box(h, { paddingBlock: 4 }).children(
    Stack(h, { gap: 4 }).children(
      Stack(h, {
        direction: "row",
        align: "center",
        justify: hasLeading ? "between" : "end",
        gap: 8,
      }).children(
        leading,
        Stack(h, { direction: "row", align: "center", gap: 8 }).children(
          trailing,
          canReveal &&
            Button(h, {
              size: "sm",
              loading: reveal === "revealing",
              label: t("shared.confidential.reveal_all"),
              onPress: onReveal,
            }),
          canHide &&
            Button(h, {
              size: "sm",
              label: t("shared.confidential.hide_all"),
              onPress: onHide,
            })
        )
      ),
      canReveal &&
        reveal === "failed" &&
        Text(h, { tone: "danger", align: "end" })
          .attr("role", "alert")
          .children(t("shared.confidential.reveal_all_failed"))
    )
  );
};
