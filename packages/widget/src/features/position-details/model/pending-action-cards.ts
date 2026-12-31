import { isRedelegation } from "../../../domain/action/pending-action.ts";
import type { YieldPendingActionType } from "../../../domain/earn/action-models.ts";
import {
  getPendingActionUrgency,
  type PendingActionBalance,
} from "../../../domain/portfolio/position-callout.ts";
import { getLeadingPendingAction } from "./hub.ts";

type CardOffer = {
  readonly id: string;
  readonly pendingAction: { readonly type: YieldPendingActionType };
  readonly yieldBalance: PendingActionBalance;
};

/**
 * One balance's card on a position's page: the balance and the Pending
 * Actions it offers. A type offered once is a button; a type offered more
 * than once, such as one withdrawal per stake account, is a row each, since
 * their buttons alone would read alike.
 */
export type PendingActionCard<Offer extends CardOffer> = Readonly<{
  id: string;
  balance: Offer["yieldBalance"];
  buttons: ReadonlyArray<Offer>;
  rows: ReadonlyArray<Offer>;
  /** The action the page leads with, when this card holds it. */
  lead: Offer | null;
  /**
   * How the card stands out: `warning` for a required Redelegation, away
   * from a Non-earning Validator, which the card says; `primary` for the
   * card holding the action the page leads with; null otherwise.
   */
  emphasis: "primary" | "warning" | null;
}>;

/**
 * A card per balance offering Pending Actions, in the order the API lists
 * them: the card holding the leading action (`getLeadingPendingAction`)
 * first, then those warning of a required Redelegation, then the rest.
 */
export const getPendingActionCards = <Offer extends CardOffer>(
  offers: ReadonlyArray<Offer>
): ReadonlyArray<PendingActionCard<Offer>> => {
  const leading = getLeadingPendingAction(offers);
  const byBalance = new Map<Offer["yieldBalance"], Offer[]>();
  for (const offer of offers) {
    byBalance.set(offer.yieldBalance, [
      ...(byBalance.get(offer.yieldBalance) ?? []),
      offer,
    ]);
  }

  const cards = [...byBalance].map(
    ([balance, actions]): PendingActionCard<Offer> => {
      const offeredOnce = (offer: Offer) =>
        actions.filter(
          ({ pendingAction }) => pendingAction.type === offer.pendingAction.type
        ).length === 1;
      const lead =
        leading !== null && actions.includes(leading) ? leading : null;
      const warns = actions.some(
        ({ pendingAction }) =>
          isRedelegation(pendingAction.type, balance.type) &&
          getPendingActionUrgency({
            balance,
            type: pendingAction.type,
          }) === "required"
      );
      const getEmphasis = () => {
        if (warns) return "warning";
        return lead === null ? null : "primary";
      };
      return {
        id: actions.map(({ id }) => id).join("|"),
        balance,
        buttons: actions.filter(offeredOnce),
        rows: actions.filter((offer) => !offeredOnce(offer)),
        lead,
        emphasis: getEmphasis(),
      };
    }
  );

  return [
    ...cards.filter(({ lead }) => lead !== null),
    ...cards.filter(({ lead, emphasis }) => lead === null && emphasis !== null),
    ...cards.filter(({ emphasis }) => emphasis === null),
  ];
};
