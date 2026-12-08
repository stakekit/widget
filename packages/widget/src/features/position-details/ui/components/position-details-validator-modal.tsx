import { useAtomMount } from "@effect/atom-react";
import { useTranslation } from "react-i18next";

import { SelectValidator } from "../../../yield-entry/views";
import { positionDetailsPendingActions } from "../../state/actions/pending-action";
import { usePositionDetailsWorkflowKey } from "../use-exit-or-pending-action";
import { usePositionDetails } from "../use-position-details";

/** Closes the sheet when the page holding it goes, as for a started flow. */
const SheetLifetime = () => {
  useAtomMount(
    positionDetailsPendingActions.sheetMount(usePositionDetailsWorkflowKey())
  );
  return null;
};

/**
 * Rendered next to the whole position-details surface, not inside the exit
 * section: pending actions can require validator selection while the position
 * has nothing to exit. A choice starts the action's flow with the sheet still
 * open: the flow's Review replaces the page, so the page never shows between
 * the sheet and it. A flow that does not start closes the sheet.
 */
export const PositionDetailsValidatorModal = () => {
  const {
    integrationData: integrationDataValue,
    validatorsData,
    validatorSearch,
    onValidatorSearch,
    hasMoreValidators,
    isLoadingMoreValidators,
    isSearchingValidators,
    onLoadMoreValidators,
    validatorAddressesHandling,
    onValidatorsSubmit,
  } = usePositionDetails();

  const { t } = useTranslation();

  if (
    !integrationDataValue ||
    !validatorAddressesHandling.showValidatorsModal
  ) {
    return null;
  }

  return (
    <>
      <SheetLifetime />
      <SelectValidator
        open
        onOpenChange={(open) => {
          if (open) return;
          onValidatorSearch("");
          validatorAddressesHandling.closeModal();
        }}
        selectedValidators={validatorAddressesHandling.selectedValidatorKeys}
        onItemClick={(val) => {
          // A start under way: Review replaces the page next.
          if (validatorAddressesHandling.starting) return;
          validatorAddressesHandling.onItemClick(val);

          if (validatorAddressesHandling.multiSelect) return;

          onValidatorsSubmit();
        }}
        closesOnSelect={false}
        search={{ value: validatorSearch, onValueChange: onValidatorSearch }}
        selectedStake={integrationDataValue}
        isLoading={isSearchingValidators}
        validators={validatorsData}
        hasMore={hasMoreValidators}
        onLoadMore={onLoadMoreValidators}
        isLoadingMore={isLoadingMoreValidators}
        multiSelect={validatorAddressesHandling.multiSelect}
        {...(validatorAddressesHandling.multiSelect
          ? {
              confirm: {
                label: t("position_details.select_validators.submit"),
                onClick: () => onValidatorsSubmit(),
                disabled: validatorAddressesHandling.submitDisabled,
              },
            }
          : {})}
      />
    </>
  );
};
