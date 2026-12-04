import { useTranslation } from "react-i18next";

import { minimumLedgerLiveVersion } from "../../../../domain/wallet/ledger-live-version";
import { ShellNotice } from "../shell-notice";

/** Shown in place of the Widget inside a Ledger Live older than it supports. */
export const LedgerLiveUpdateRequired = () => {
  const { t } = useTranslation();

  return (
    <ShellNotice
      testId="ledger-live-update-required"
      icon="WarningIcon"
      title={t("help_modals.ledger_live_update_required.title")}
      description={t("help_modals.ledger_live_update_required.description", {
        version: minimumLedgerLiveVersion,
      })}
    />
  );
};
