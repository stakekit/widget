import { useAtomSet, useAtomValue } from "@effect/atom-react";
import type BigNumber from "bignumber.js";

import {
  hidePositionDetailsBalancesAtom,
  revealPositionDetailsBalancesAtom,
  revealPositionDetailsBalancesStatusAtom,
} from "../state/actions/reveal";
import {
  loadMorePositionDetailsValidatorsAtom,
  positionDetailsViewAtom,
  refreshPositionDetailsKycAtom,
  retryPositionDetailsAtom,
  setPositionDetailsExitAmountAtom,
  setPositionDetailsValidatorSearchViewAtom,
  setPositionDetailsExitMaxAmountAtom,
  setPositionDetailsExitReceiveTokenAtom,
  submitPositionDetailsExitAtom,
} from "../state/details-view";
import { useExitOrPendingAction } from "./use-exit-or-pending-action";
import { usePendingActions } from "./use-pending-actions";

export const usePositionDetails = () => {
  const { dispatch, workflowKey } = useExitOrPendingAction();
  const view = useAtomValue(positionDetailsViewAtom(workflowKey));
  const setAmount = useAtomSet(setPositionDetailsExitAmountAtom(workflowKey));
  const setMaxAmount = useAtomSet(
    setPositionDetailsExitMaxAmountAtom(workflowKey)
  );
  const setReceiveToken = useAtomSet(
    setPositionDetailsExitReceiveTokenAtom(workflowKey)
  );
  const submitExit = useAtomSet(submitPositionDetailsExitAtom(workflowKey));
  const refreshKyc = useAtomSet(refreshPositionDetailsKycAtom(workflowKey));
  const hideBalances = useAtomSet(hidePositionDetailsBalancesAtom(workflowKey));
  const revealBalances = useAtomSet(
    revealPositionDetailsBalancesAtom(workflowKey)
  );
  const revealStatus = useAtomValue(
    revealPositionDetailsBalancesStatusAtom(workflowKey)
  );
  const loadMoreValidators = useAtomSet(
    loadMorePositionDetailsValidatorsAtom(workflowKey)
  );
  const retry = useAtomSet(retryPositionDetailsAtom(workflowKey));
  const setValidatorSearch = useAtomSet(
    setPositionDetailsValidatorSearchViewAtom(workflowKey)
  );
  const {
    onPendingActionAmountChange,
    pendingActions,
    pendingActionCards,
    onPendingActionClick,
    onValidatorsSubmit,
    validatorAddressesHandling,
  } = usePendingActions({
    dispatch,
    workflowKey,
  });

  return {
    ...view,
    onKycStatusRefresh: () => refreshKyc(undefined),
    onLoadMoreValidators: () => loadMoreValidators(undefined),
    onMaxClick: () => setMaxAmount(undefined),
    onValidatorSearch: setValidatorSearch,
    onPendingActionAmountChange,
    onPendingActionClick,
    onReceiveTokenSelect: setReceiveToken,
    onHideBalances: () => hideBalances(undefined),
    onRevealBalances: () => revealBalances(undefined),
    onRetry: () => retry(undefined),
    revealFailed: revealStatus.failed,
    revealing: revealStatus.revealing,
    onUnstakeAmountChange: (amount: BigNumber) => setAmount(amount),
    onUnstakeClick: () => submitExit(undefined),
    onValidatorsSubmit,
    pendingActionCards,
    pendingActions,
    validatorAddressesHandling,
  };
};
