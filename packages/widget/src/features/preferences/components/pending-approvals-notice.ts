import type { Html } from "effect/ui/html";

import type { SKWallet } from "../../../domain/wallet/contract.ts";
import type { HostProfile } from "../../../services/config/host-profile.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { canTrackExternalRequests } from "../../../services/wallet/external-provider.ts";
import { Notice } from "../../../ui/index.ts";

/**
 * The notice the Steps pages show while a wallet may hold the transaction
 * for approvals. For an eligible step a host wallet that tracks its requests
 * (`getTransactionStatus`, read live from the configuration) says the
 * request waits there and the action resumes from Activity. Otherwise, a
 * host whose wallets wait for approvals (Host Profile
 * `showsPendingApprovalsNotice`) tells the user to review and sign in the
 * wallet. Nothing for other hosts.
 */
export const PendingApprovalsNotice = <M>(
  h: Html.H<M>,
  {
    translator: { t },
    acceptsExternalRequest,
    configuration: { externalProviders, hostProfile },
  }: Readonly<{
    translator: Translator;
    acceptsExternalRequest: boolean;
    configuration: Readonly<{
      externalProviders?:
        | Readonly<{ provider: Pick<SKWallet, "getTransactionStatus"> }>
        | undefined;
      hostProfile: Pick<HostProfile, "showsPendingApprovalsNotice">;
    }>;
  }>
) => {
  if (acceptsExternalRequest && canTrackExternalRequests(externalProviders)) {
    return Notice(h, {
      tone: "info",
      title: t("steps.pending_requests"),
      body: t("steps.pending_requests_desc"),
    });
  }
  return hostProfile.showsPendingApprovalsNotice
    ? Notice(h, {
        tone: "warning",
        title: t("steps.pending_approvals"),
        body: t("steps.pending_approvals_desc"),
      })
    : null;
};
