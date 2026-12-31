import type { Html } from "effect/ui/html";

import { DetailRows } from "../../../ui/index.ts";
import { getYieldImpactRows } from "../model/yield-impact.ts";

/** Passive estimates beside the amount, not announcements on every keystroke. */
export const YieldImpact = <M>(
  h: Html.H<M>,
  input: Parameters<typeof getYieldImpactRows>[0]
) => {
  const rows = getYieldImpactRows(input);
  return rows.length > 0 ? DetailRows(h, { rows }) : null;
};
