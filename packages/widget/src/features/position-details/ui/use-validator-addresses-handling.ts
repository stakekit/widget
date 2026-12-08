import { useAtomSet, useAtomValue } from "@effect/atom-react";

import type { EarnValidator } from "../../../domain/earn/validator";
import { positionDetailsPendingActions } from "../state/actions/pending-action";
import type { PositionDetailsWorkflowKey } from "../state/workflow";

export const useValidatorAddressesHandling = (
  workflowKey: PositionDetailsWorkflowKey
) => {
  const state = useAtomValue(
    positionDetailsPendingActions.modalView(workflowKey)
  );
  const starting = useAtomValue(
    positionDetailsPendingActions.starting(workflowKey)
  );
  const close = useAtomSet(
    positionDetailsPendingActions.closeModal(workflowKey)
  );
  const toggle = useAtomSet(
    positionDetailsPendingActions.toggleValidator(workflowKey)
  );
  const open = useAtomSet(positionDetailsPendingActions.openModal(workflowKey));
  const isOpen = state._tag === "Open";
  return {
    closeModal: () => close(undefined),
    multiSelect: state.multiSelect,
    onItemClick: (validator: EarnValidator) => toggle(validator),
    openModal: open,
    pendingAction: isOpen ? state.pendingAction.pendingAction : null,
    selectedValidatorKeys: new Set(state.selectedValidators.keys()),
    showValidatorsModal: isOpen,
    starting,
    submitDisabled: starting || state.selectedValidators.size === 0,
    yieldBalance: isOpen ? state.pendingAction.yieldBalance : null,
  };
};
