import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type { EnterReviewIntake } from "../../../../domain/yield-flow/enter-review-intake.ts";
import { EarnPage } from "../earn-page.ts";

/**
 * The Dashboard Layout's Earn tab: the form beside the details of its
 * selection. `category` is the Yield Category tab that opened it, which it
 * selects; `key` tells each opening apart, so a category tab replays the
 * page's entrance.
 */
export const DashboardEarnPage = <M, R>(
  h: Html.H<M>,
  {
    key,
    category,
    flow,
    review,
    onTokensReady,
  }: Readonly<{
    key: string;
    category: YieldCategory | null;
    flow: View.Input<M, R>;
    review: Readonly<{ intake: EnterReviewIntake | null }> | undefined;
    onTokensReady: M;
  }>
) =>
  EarnPage(h, {
    key,
    props: { arrangement: "split", category, review },
    slots: { flow },
    onEmit: { TokensReady: () => onTokensReady },
  });
