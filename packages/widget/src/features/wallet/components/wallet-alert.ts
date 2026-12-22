import type { Html } from "effect/ui/html";

import { Notice } from "../../../ui/index.ts";

/** Says what a wallet command could not do, announced as it appears. */
export const WalletAlert = <M>(h: Html.H<M>, text: string) =>
  Notice(h, { tone: "danger", role: "alert", body: text });
