import { toLowerCase } from "effect/String";

import { getPendingActionLabelContext } from "../../../domain/action/pending-action.ts";
import { isCampaignRewardsBalance } from "../../../domain/earn/campaign-rewards.ts";
import { isEncryptedBalance } from "../../../domain/earn/confidential-vault.ts";
import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import { getPendingActionReturn } from "../../../domain/earn/denomination.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  isDepositYieldType,
} from "../../../domain/earn/yield.ts";
import { findNonEarningValidator } from "../../../domain/portfolio/position-callout.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { amountSeparators } from "../../../shared/lib/amount-value.ts";
import { humanizeEnumValue } from "../../../shared/lib/formatters.ts";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import {
  ActionCard,
  AmountPanel,
  Button,
  RichText,
  Stack,
  Text,
  TextStrong,
} from "../../../ui/index.ts";
import { SelectValidator } from "../../validator-selection/views.ts";
import { blockerLabel } from "../../yield-entry/index.ts";
import { pendingActionNeedsValidatorSelection } from "../model/flow-actions.ts";
import {
  pendingActionCards,
  positionPendingActions,
  type PositionPendingAction,
  type ValidatorSelection,
} from "../model/pending-actions.ts";
import type { PositionForms } from "../model/position-draft.ts";
import { getPricedFiat } from "../model/priced-fiat.ts";
import {
  PositionActionsMessage as Msg,
  type H,
  reviewIntent,
} from "./position-action-message.ts";
import type { PositionActionFacts } from "./position-details-source.ts";

export const offersFor = (
  position: Pick<
    PositionActionFacts,
    "integration" | "balancesByType" | "prices" | "pricesStatus"
  >,
  amounts: typeof PositionForms.Type.pendingAmounts
): ReadonlyArray<PositionPendingAction> => {
  const { integration, balancesByType, prices, pricesStatus } = position;
  return integration === null || balancesByType === null
    ? []
    : positionPendingActions({
        amounts,
        balancesByType,
        integration,
        prices,
        pricesStatus,
      });
};

/** A reopened offer restores only validators its current rules still allow. */
export const restoreSelection = (
  opened: ValidatorSelection,
  saved: typeof PositionForms.Type.validators
) => {
  const chosen = saved
    .find((entry) => entry.offerId === opened.offerId)
    ?.chosen.filter((item) => !opened.excluded.includes(item.key));
  return chosen?.length
    ? { ...opened, chosen: opened.multiSelect ? chosen : chosen.slice(0, 1) }
    : opened;
};

type PendingView = Readonly<{
  integration: EarnYieldWithProvider;
  translator: Translator;
  shrink: boolean;
  openedOffer: string | null;
  offers: ReadonlyArray<PositionPendingAction>;
}>;

/** The tint of the card the page leads with. */
const leadTone = { primary: "accent", warning: "warning" } as const;

/** Each offer returns to its own action, even on a card with several. */
const validatorPickerKey = (offerId: string) =>
  `pending-action-validators:${offerId}`;

/** A validator picker is not a direct link to Review. */
const pendingActionTarget = (offer: PositionPendingAction) =>
  pendingActionNeedsValidatorSelection(offer.pendingAction)
    ? { pickerKey: validatorPickerKey(offer.id) }
    : { onIntent: offer.validation === null ? reviewIntent : undefined };

/** The cards of the balances offering Pending Actions, the lead first. */
export const pendingActionsView = (h: H, input: PendingView) => {
  const { integration, translator, openedOffer, offers } = input;
  const { t, language: locale } = translator;
  const cards = pendingActionCards(offers);
  if (cards.length === 0) return null;
  const confidential = isConfidentialYield(integration);

  return Stack(h, { gap: 8 }).children(
    ...cards.map((card) => {
      const { balance } = card;
      const labelContextOf = (offer: PositionPendingAction) =>
        getPendingActionLabelContext(offer.pendingAction.type, balance.type, {
          confidential,
        });
      const labelOf = (offer: PositionPendingAction) => {
        const context = labelContextOf(offer);
        return t(
          `position_details.pending_action_button.${toLowerCase(offer.pendingAction.type)}` as const,
          {
            ...(context === undefined ? {} : { context }),
            // Types the API adds before a translation exists read humanized.
            defaultValue: humanizeEnumValue(offer.pendingAction.type),
          }
        );
      };
      // An action taking an amount opens it in the card, and the amount's
      // own button runs it.
      const toAction = (offer: PositionPendingAction) => {
        const takesAmount = offer.amount !== null;
        const isOpen = openedOffer === offer.id;
        return {
          label: labelOf(offer),
          primary: offer === card.lead && !isOpen,
          expanded: takesAmount ? isOpen : undefined,
          ...(!takesAmount && pendingActionTarget(offer)),
          onPress: takesAmount
            ? Msg.ToggledPendingAmount({ offerId: offer.id })
            : Msg.PressedPendingAction({ offerId: offer.id }),
        };
      };
      const nonEarning = findNonEarningValidator(balance);
      const rowTitle = (offer: PositionPendingAction, index: number) => {
        const rowAmount = offer.amount ?? offer.pendingAction.amount;
        return rowAmount
          ? `${formatTokenAmount(rowAmount, locale, "down")} ${balance.token.symbol}`
          : t("position_details.action_card.row", {
              action: labelOf(offer),
              index: index + 1,
              count: card.rows.length,
            });
      };
      const balanceLabel = (() => {
        if (isCampaignRewardsBalance(balance)) {
          return t("position_details.balance_type.campaign_rewards");
        }
        if (
          card.buttons.some(
            (offer) => labelContextOf(offer) === "instant_withdrawal"
          )
        ) {
          return t(
            "position_details.action_card.balance.withdrawable_instant_withdrawal"
          );
        }
        if (
          balance.type === "active" &&
          isDepositYieldType(getExtendedYieldType(integration))
        ) {
          return t("position_details.action_card.balance.active_deposit");
        }
        return t(
          `position_details.action_card.balance.${balance.type}` as const
        );
      })();
      const amount = isEncryptedBalance(balance)
        ? t("shared.confidential.hidden")
        : formatTokenAmount(balance.amount, locale, "down");
      const collectable =
        balance.type === "claimable" || balance.type === "withdrawable";
      const cancelReturn = card.buttons
        .map((offer) =>
          getPendingActionReturn(offer.pendingAction.type, balance)
        )
        .find((value) => value !== null);
      const usd =
        balance.amountUsd && balance.amountUsd.isGreaterThan(0)
          ? formatUsd(balance.amountUsd, locale)
          : null;
      const description = (() => {
        if (card.emphasis === "warning" && nonEarning) {
          return t("position_details.action_card.not_earning", {
            context: nonEarning.status === "jailed" ? "jailed" : "inactive",
            validator: nonEarning.name ?? nonEarning.address,
          });
        }
        return cancelReturn
          ? t("position_details.cancel_returns", {
              symbol: cancelReturn.token.symbol,
            })
          : undefined;
      })();
      const opened = [...card.buttons, ...card.rows].find(
        (offer) => offer.id === openedOffer
      );
      const openedAmount = opened?.amount ?? null;
      return ActionCard(h, {
        tone: card.emphasis === null ? undefined : leadTone[card.emphasis],
        label: balanceLabel,
        title: RichText(h, {
          text: t("position_details.action_card.title", {
            ...(usd === null ? {} : { context: "usd" }),
            amount,
            symbol: balance.token.symbol,
            usd: usd ?? "",
          }),
          parts: {
            bold: (content) =>
              collectable
                ? Text(h, {
                    as: "strong",
                    weight: "semibold",
                    tone: "success",
                  }).children(...content)
                : TextStrong(h).children(...content),
            muted: (content) =>
              Text(h, { variant: "caption", tone: "muted" }).children(
                ...content
              ),
          },
        }),
        description,
        actions: card.buttons.map(toAction),
        items: card.rows.map((offer, index) => ({
          key: offer.id,
          title: rowTitle(offer, index),
          action: toAction(offer),
        })),
        testId: `pending-action-card-${balance.type}`,
        content:
          opened !== undefined && openedAmount !== null
            ? pendingAmountView(
                h,
                input,
                opened,
                openedAmount,
                opened === card.lead
              )
            : undefined,
      }).key(card.id);
    })
  );
};

/** The amount a pending action acts on, opened in its card, with its button. */
const pendingAmountView = (
  h: H,
  { translator, shrink }: Pick<PendingView, "translator" | "shrink">,
  offer: PositionPendingAction,
  amount: NonNullable<PositionPendingAction["amount"]>,
  lead: boolean
) => {
  const { t, language: locale } = translator;
  return AmountPanel(h, {
    key: `pending-amount-${offer.id}`,
    shrink,
    label: t("shared.amount"),
    value: amount.toFixed(),
    onChange: (value) => Msg.ChangedPendingAmount({ key: offer.key, value }),
    separators: amountSeparators(locale),
    pasteError: t("shared.amount_paste_error"),
    error:
      offer.validation === null
        ? undefined
        : blockerLabel(
            offer.validation === "Required" ? "EnterAmount" : offer.validation,
            offer.yieldBalance.token.symbol,
            t
          ),
    token: Button(h, {
      size: "sm",
      disabled: offer.validation !== null,
      variant: lead ? "primary" : "secondary",
      label: t("shared.continue"),
      ...pendingActionTarget(offer),
      onPress: Msg.PressedPendingAction({ offerId: offer.id }),
    }),
    ...getPricedFiat({
      amountUsd: offer.amountUsd,
      locale,
      status: offer.amountUsdStatus,
    }),
  });
};

/** The validators to choose for the open pending action. */
export const validatorSelectionView = (
  h: H,
  {
    selection,
    integration,
    translator,
    listed,
    controls,
  }: Readonly<{
    selection: ValidatorSelection;
    integration: EarnYieldWithProvider;
    translator: Translator;
    listed: Readonly<{
      loading: boolean;
      hasMore: boolean;
      loadingMore: boolean;
      items: ReadonlyArray<EarnValidator>;
    }>;
    controls: Readonly<{
      validatorsViewMore: boolean;
      starting: boolean;
      validatorSearch: string;
    }>;
  }>
) => {
  const { t } = translator;
  return SelectValidator(h, {
    key: validatorPickerKey(selection.offerId),
    open: true,
    onClose: Msg.ClosedValidators(),
    loading: listed.loading,
    selectedValidators: selection.chosen.map(({ key }) => key),
    onSelect: (key) => Msg.ChoseValidator({ key }),
    viewMore: controls.validatorsViewMore,
    onViewMore: Msg.PressedViewAllValidators(),
    onLoadMore: Msg.ReachedValidatorsEnd(),
    hasMore: listed.hasMore,
    loadingMore: listed.loadingMore,
    validators: listed.items,
    selectedStake: integration,
    multiSelect: selection.multiSelect,
    confirm: selection.multiSelect
      ? {
          label:
            selection.chosen.length === 0
              ? t("details.cta_blocker.select_validator")
              : t("position_details.select_validators.submit"),
          onIntent: reviewIntent,
          onPress: Msg.SubmittedValidators(),
          disabled: controls.starting || selection.chosen.length === 0,
        }
      : undefined,
    search: {
      value: controls.validatorSearch,
      onChange: (value) => Msg.SearchedValidators({ value }),
    },
    translator,
  });
};
