import { toLowerCase } from "effect/String";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { getPendingActionLabelContext } from "../../../../domain/action/pending-action";
import { isCampaignRewardsBalance } from "../../../../domain/earn/campaign-rewards";
import { isConfidentialYield } from "../../../../domain/earn/confidential";
import { isEncryptedBalance } from "../../../../domain/earn/confidential-vault";
import { getPendingActionReturn } from "../../../../domain/earn/denomination";
import {
  getExtendedYieldType,
  isDepositYieldType,
} from "../../../../domain/earn/yield";
import { findNonEarningValidator } from "../../../../domain/portfolio/position-callout";
import { humanizeEnumValue } from "../../../../shared/lib/formatters";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../../shared/lib/number-format";
import { useWidgetPresentation } from "../../../../shared/react/widget-presentation";
import { ActionCard, Stack, Text } from "../../../../ui/index";
import type { PendingActionCard } from "../../model/pending-action-cards";
import { getPricedFiat } from "../../model/priced-fiat";
import type { PositionDetailsPendingActionView as Offer } from "../../state/workflow-view";
import { usePositionDetails } from "../use-position-details";
import { AmountBlock } from "./amount-block";

/** The tint of the card the page leads with. */
const leadTone = { primary: "accent", warning: "warning" } as const;

/**
 * A card for each balance offering Pending Actions, such as the rewards to
 * claim or restake, with a button per action; nothing when there is none.
 * The card holding the leading action comes first, as the page's primary
 * action. An action that takes an amount opens its amount in the card.
 */
export const PositionDetailsPendingActions = () => {
  const { pendingActionCards } = usePositionDetails();
  // Ephemeral choice: which action's amount is open. It resets when the
  // page remounts after a flow.
  const [opened, setOpened] = useState<string | null>(null);

  if (pendingActionCards.length === 0) return null;

  return (
    <Stack gap={8}>
      {pendingActionCards.map((card) => (
        <BalanceActionCard
          key={card.id}
          card={card}
          opened={opened}
          onOpenedChange={setOpened}
        />
      ))}
    </Stack>
  );
};

const BalanceActionCard = ({
  card,
  opened,
  onOpenedChange,
}: {
  readonly card: PendingActionCard<Offer>;
  readonly opened: string | null;
  readonly onOpenedChange: (id: string | null) => void;
}) => {
  const { t } = useTranslation();
  const { locale } = useWidgetPresentation();
  const { integrationData, onPendingActionAmountChange, onPendingActionClick } =
    usePositionDetails();

  if (!integrationData) return null;

  const { balance } = card;
  const confidential = isConfidentialYield(integrationData);
  const labelContextOf = (offer: Offer) =>
    getPendingActionLabelContext(offer.pendingAction.type, balance.type, {
      confidential,
    });
  const labelOf = (offer: Offer) => {
    const context = labelContextOf(offer);
    return t(
      `position_details.pending_action_button.${toLowerCase(offer.pendingAction.type)}`,
      {
        ...(context === undefined ? {} : { context }),
        // Types the API adds before a translation exists read humanized.
        defaultValue: humanizeEnumValue(offer.pendingAction.type),
      }
    );
  };
  const run = (offer: Offer) =>
    onPendingActionClick({
      pendingAction: offer.pendingAction,
      yieldBalance: offer.yieldBalance,
    });
  // An action taking an amount opens it in the card, and the amount's own
  // button runs it.
  const toAction = (offer: Offer) => {
    const takesAmount = offer.amount !== null;
    const isOpen = opened === offer.id;
    return {
      label: labelOf(offer),
      primary: offer === card.lead && !isOpen,
      ...(takesAmount ? { expanded: isOpen } : {}),
      onClick: takesAmount
        ? () => onOpenedChange(isOpen ? null : offer.id)
        : () => run(offer),
    };
  };

  const nonEarning = findNonEarningValidator(balance);
  // A row's amount: the one its action acts on, as entered or offered.
  const rowTitle = (offer: Offer, index: number) => {
    const rowAmount = offer.amount ?? offer.pendingAction.amount;
    return rowAmount
      ? `${formatTokenAmount(rowAmount, locale, "down")} ${balance.token.symbol}`
      : t("position_details.action_card.row", {
          action: labelOf(offer),
          index: index + 1,
          count: card.rows.length,
        });
  };
  const getBalanceLabel = () => {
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
      isDepositYieldType(getExtendedYieldType(integrationData))
    ) {
      return t("position_details.action_card.balance.active_deposit");
    }
    return t(`position_details.action_card.balance.${balance.type}`);
  };
  const amount = isEncryptedBalance(balance)
    ? t("shared.confidential.hidden")
    : formatTokenAmount(balance.amount, locale, "down");
  const collectable =
    balance.type === "claimable" || balance.type === "withdrawable";

  const cancelReturn = card.buttons
    .map((offer) => getPendingActionReturn(offer.pendingAction.type, balance))
    .find((value) => value !== null);
  const usd =
    balance.amountUsd && balance.amountUsd.isGreaterThan(0)
      ? formatUsd(balance.amountUsd, locale)
      : null;
  const getDescription = () => {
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
  };
  const description = getDescription();

  const openedOffer = [...card.buttons, ...card.rows].find(
    (offer) => offer.id === opened
  );

  return (
    <ActionCard
      {...(card.emphasis === null ? {} : { tone: leadTone[card.emphasis] })}
      label={getBalanceLabel()}
      title={
        <Trans
          i18nKey="position_details.action_card.title"
          context={usd === null ? undefined : "usd"}
          values={{ amount, symbol: balance.token.symbol, usd }}
          components={{
            bold: collectable ? (
              <Text as="strong" weight="semibold" tone="success" />
            ) : (
              <Text.Strong />
            ),
            muted: <Text as="span" variant="caption" tone="muted" />,
          }}
        />
      }
      {...(description === undefined ? {} : { description })}
      actions={card.buttons.map(toAction)}
      items={card.rows.map((offer, index) => ({
        key: offer.id,
        title: rowTitle(offer, index),
        action: toAction(offer),
      }))}
      testId={`pending-action-card-${balance.type}`}
    >
      {openedOffer?.amount ? (
        <AmountBlock
          variant="action"
          primary={openedOffer === card.lead}
          onAmountChange={(value) =>
            onPendingActionAmountChange({
              balanceType: openedOffer.yieldBalance.type,
              token: openedOffer.yieldBalance.token,
              actionType: openedOffer.pendingAction.type,
              passthrough: openedOffer.pendingAction.passthrough,
              amount: value,
            })
          }
          value={openedOffer.amount}
          canChangeAmount
          onClick={() => run(openedOffer)}
          label={t("shared.continue")}
          onMaxClick={null}
          {...getPricedFiat({
            amountUsd: openedOffer.amountUsd,
            locale,
            status: openedOffer.amountUsdStatus,
          })}
          balance={null}
          exitAmountError={openedOffer.validation !== null}
        />
      ) : null}
    </ActionCard>
  );
};
