import type { Html } from "effect/ui/html";

import type { HostProfile } from "../../../services/config/host-profile.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { Notice } from "../../../ui/index.ts";

/**
 * The warning a host whose wallets wait for approvals shows on the Steps
 * pages (Host Profile `showsPendingApprovalsNotice`): the transactions wait
 * in the wallet for the user to review and sign. Nothing for other hosts.
 */
export const PendingApprovalsNotice = <M>(
  h: Html.H<M>,
  {
    translator: { t },
    hostProfile,
  }: Readonly<{
    translator: Translator;
    hostProfile: Pick<HostProfile, "showsPendingApprovalsNotice">;
  }>
) =>
  hostProfile.showsPendingApprovalsNotice
    ? Notice(h, {
        tone: "warning",
        title: t("steps.pending_approvals"),
        body: t("steps.pending_approvals_desc"),
      })
    : null;
