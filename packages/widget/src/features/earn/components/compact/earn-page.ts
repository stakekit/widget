import type { Html } from "effect/ui/html";

import { EarnPage } from "../earn-page.ts";

/**
 * The Compact Layout's Earn tab: every control in one column. It tells the
 * Layout when the token catalog settled (`onTokensReady`).
 */
export const CompactEarnPage = <M>(
  h: Html.H<M>,
  { onTokensReady }: Readonly<{ onTokensReady: M }>
) =>
  EarnPage(h, {
    key: "earn",
    props: { arrangement: "stacked", category: null },
    onEmit: {
      TokensReady: () => onTokensReady,
      // Only the Dashboard's category tabs ask for one.
      TookCategory: () => undefined,
    },
  });
