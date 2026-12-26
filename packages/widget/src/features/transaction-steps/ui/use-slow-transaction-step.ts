import { useAtomValue } from "@effect/atom-react";

import { getInFlightTransactionStepId } from "../model/transaction-step";
import { slowTransactionStepAtom } from "../state/slow-transaction-step";

/** See `slowTransactionStepAtom`. */
export const useSlowTransactionStep = (
  steps: Parameters<typeof getInFlightTransactionStepId>[0]
): string | null =>
  useAtomValue(slowTransactionStepAtom(getInFlightTransactionStepId(steps)));
