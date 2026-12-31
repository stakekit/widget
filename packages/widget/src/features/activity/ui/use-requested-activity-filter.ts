import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useLayoutEffect } from "react";
import { useLocation } from "react-router";

import { useWidgetRouteState } from "../../navigation/index";
import { filteredActivityRoute } from "../model/activity-route";
import { activityFilterChoiceAtom } from "../state/page-resources";

/**
 * Takes the filter the navigation to this page asked for, once per history
 * entry. True until then: what shows is still filtered as before.
 */
export const useRequestedActivityFilter = (): boolean => {
  const { key } = useLocation();
  const requested = useWidgetRouteState(filteredActivityRoute)?.filter;
  const { requestKey } = useAtomValue(activityFilterChoiceAtom);
  const choose = useAtomSet(activityFilterChoiceAtom);
  const waiting = requested !== undefined && requestKey !== key;

  useLayoutEffect(() => {
    if (waiting) choose({ filter: requested, requestKey: key });
  }, [choose, key, requested, waiting]);

  return waiting;
};
