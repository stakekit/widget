import { useState } from "react";
import { useTranslation } from "react-i18next";

import { getExtendedYieldType } from "../../../../domain/earn/yield";
import { Stack, Tabs, Text } from "../../../../ui/index";
import { getYieldTypeLabels } from "../../../yield-presentation/index";
import {
  getLeadingPendingAction,
  type PositionDetailsAmountAction,
  positionDetailsHubHasContent,
  resolvePositionDetailsActionCapabilities,
  resolvePositionDetailsAmountActions,
} from "../../model/hub";
import { usePositionDetails } from "../use-position-details";
import { PositionDetailsEnterActions } from "./position-details-enter-actions";
import { PositionDetailsExitActions } from "./position-details-exit-actions";
import { PositionDetailsPendingActions } from "./position-details-pending-actions";
import { PositionDetailsSkeleton } from "./position-details-skeleton";
import { PositionDetailsValidatorModal } from "./position-details-validator-modal";

/**
 * A position's actions under its summary: first a card for each balance
 * offering one-click actions, such as rewards to claim, the one the page
 * leads with first, so it stays in view above the amount form; then, under
 * a heading that sets them apart from those cards, the amount actions
 * (exit, and entering further) as tabs, the exit selected first, the
 * selected one's form in their panel; with one action, its form alone.
 * With a required action, the forms' calls to action step down to secondary.
 */
export const PositionDetailsActions = () => {
  const { t } = useTranslation();
  const positionDetails = usePositionDetails();
  // Ephemeral choice: it resets when the page remounts after a flow, so the
  // page opens on the exit again. Not Atom-backed for that reason.
  const [chosen, setChosen] = useState<PositionDetailsAmountAction | null>(
    null
  );
  const { integrationData } = positionDetails;

  if (positionDetails.page._tag === "Loading") {
    return <PositionDetailsSkeleton />;
  }
  if (!integrationData || !positionDetails.positionBalancesByType) return null;

  if (!positionDetailsHubHasContent(positionDetails)) {
    return <Text tone="muted">{t("position_details.no_actions")}</Text>;
  }

  const pendingActions = positionDetails.pendingActions ?? [];
  const actions = resolvePositionDetailsAmountActions(
    resolvePositionDetailsActionCapabilities(positionDetails)
  );
  const action =
    chosen !== null && actions.includes(chosen) ? chosen : actions[0];
  const ctaVariant =
    getLeadingPendingAction(pendingActions) === null ? "primary" : "secondary";
  const labels: Record<PositionDetailsAmountAction, string> = {
    enter: getYieldTypeLabels(integrationData, t).cta,
    exit: t(
      `position_details.unstake_label.${getExtendedYieldType(integrationData)}`
    ),
  };

  const form = (
    <Stack gap={12}>
      {action === "exit" ? (
        <PositionDetailsExitActions ctaVariant={ctaVariant} />
      ) : null}
      {action === "enter" ? (
        <PositionDetailsEnterActions ctaVariant={ctaVariant} />
      ) : null}
    </Stack>
  );

  const amountActions =
    actions.length > 1 && action !== undefined ? (
      <Tabs
        tabs={actions.map((value) => ({ value, label: labels[value] }))}
        value={action}
        onValueChange={setChosen}
        label={t("position_details.actions_label")}
      >
        {form}
      </Tabs>
    ) : (
      form
    );

  return (
    <Stack gap={16}>
      <PositionDetailsPendingActions />

      {pendingActions.length > 0 && actions.length > 0 ? (
        <Stack gap={8}>
          <Text variant="label" tone="muted">
            {t("position_details.manage_position")}
          </Text>
          {amountActions}
        </Stack>
      ) : (
        amountActions
      )}

      <PositionDetailsValidatorModal />
    </Stack>
  );
};
