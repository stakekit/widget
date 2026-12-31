import { useTranslation } from "react-i18next";

import { canTrackExternalRequests } from "../../../../../services/wallet/external-provider";
import { Notice } from "../../../../../ui/index";
import { useWidgetConfig } from "../../../../widget-configuration/index";

/**
 * What Steps says while a wallet may hold the transaction for approvals. For
 * a step the host wallet can hold as an External Request
 * (`getTransactionStatus`, read live from the configuration), that the
 * request waits there and the action resumes from Activity, until it is with
 * the host or can no longer be signed (`awaitsWallet`). Otherwise, for a
 * host whose wallets wait for approvals, to review and sign in the wallet.
 * Nothing for other hosts.
 */
export const PendingApprovalsNotice = ({
  acceptsExternalRequest,
  awaitsWallet,
}: {
  readonly acceptsExternalRequest: boolean;
  readonly awaitsWallet: boolean;
}) => {
  const { t } = useTranslation();
  const externalProviders = useWidgetConfig("externalProviders");
  const { showsPendingApprovalsNotice } = useWidgetConfig("hostProfile");

  if (acceptsExternalRequest && canTrackExternalRequests(externalProviders)) {
    return awaitsWallet ? (
      <Notice tone="info" title={t("steps.pending_requests")}>
        {t("steps.pending_requests_desc")}
      </Notice>
    ) : null;
  }
  return showsPendingApprovalsNotice ? (
    <Notice tone="warning" title={t("steps.pending_approvals")}>
      {t("steps.pending_approvals_desc")}
    </Notice>
  ) : null;
};
