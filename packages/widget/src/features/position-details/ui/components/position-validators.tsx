import { useTranslation } from "react-i18next";

import { getExtendedYieldType } from "../../../../domain/earn/yield";
import { Stack } from "../../../../ui/index";
import { usePositionDetails } from "../use-position-details";
import { usePositionOverview } from "../use-position-overview";
import { ProviderDetails } from "./provider-details";

/**
 * The validators a position is staked with, right after its summary: each on
 * a filled card of its own, with its status and facts.
 */
export const PositionValidators = () => {
  const { t } = useTranslation();
  const positionDetails = usePositionDetails();
  const overview = usePositionOverview();
  const { integrationData, positionRate, providersDetails } = positionDetails;

  if (
    positionDetails.page._tag === "Loading" ||
    positionDetails.positionSource !== "validator" ||
    !overview ||
    !integrationData ||
    !providersDetails?.length
  ) {
    return null;
  }

  const stakeType = t(
    `position_details.stake_type.${getExtendedYieldType(integrationData)}`
  );
  // Validators show their own rates only when they set what the position
  // earns: not over a Personalized Reward Rate, nor with nothing earning.
  const showValidatorRates =
    overview.hasEarningBalances && !positionRate?.personalized;

  return (
    <Stack gap={8} testId="position-validators">
      {providersDetails.map((provider, index) => (
        <ProviderDetails
          {...provider}
          key={provider.address ?? index}
          rewardRate={showValidatorRates ? provider.rewardRate : undefined}
          rewardType={showValidatorRates ? provider.rewardType : undefined}
          stakeType={stakeType}
          integrationData={integrationData}
        />
      ))}
    </Stack>
  );
};
