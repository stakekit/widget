import type { Html } from "effect/ui/html";

import { Box, Notice } from "../../../ui/index.ts";

/** Says what a wallet command could not do, announced as it appears. */
export const WalletAlert = <M>(h: Html.H<M>, text: string) =>
  Box(h)
    .attr("role", "alert")
    .children(Notice(h, { tone: "danger", body: text }));
