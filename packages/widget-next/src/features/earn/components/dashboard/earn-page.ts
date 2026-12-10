import type { Html } from "effect/ui/html";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import { EarnPage } from "../earn-page.ts";

/**
 * The Dashboard Layout's Earn tab: the form beside the details of its
 * selection. `category` is the Yield Category tab that opened it, which it
 * selects; `key` tells each opening apart, so a category tab replays the
 * page's entrance.
 */
export const DashboardEarnPage = <M>(
  h: Html.H<M>,
  {
    key,
    category,
    onTokensReady,
  }: Readonly<{
    key: string;
    category: YieldCategory | null;
    onTokensReady: M;
  }>
) =>
  EarnPage(h, {
    key,
    props: { arrangement: "split", category },
    onEmit: { TokensReady: () => onTokensReady },
  });
