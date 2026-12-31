import { useAtomValue } from "@effect/atom-react";
import { useTranslation } from "react-i18next";

import { widgetRoutes } from "../../../services/navigation/widget-routes";
import { formatCompactNumber } from "../../../shared/lib/number-format";
import { Button, Notice } from "../../../ui/index";
import {
  useWidgetNavigate,
  useWidgetRoutePrefixMatch,
} from "../../navigation/index";
import { filteredActivityRoute } from "../model/activity-route";
import type { ExternalRequestsCount } from "../model/external-requests";
import { externalRequestsCountAtom } from "../state/external-requests";
import { activityShownFilterAtom } from "../state/page";

/**
 * The count of the wallet's External Requests, over the shell's tab pages:
 * those the host still holds and those ready to continue. Viewing them opens
 * Activity's Pending filter. Nothing shows while there are none, or while
 * that filter already shows them.
 */
export const ExternalRequestsBanner = () => {
  const count = useAtomValue(externalRequestsCountAtom);
  const onActivity = useWidgetRoutePrefixMatch(widgetRoutes.activity) !== null;

  if (count === null) return null;
  // Only Activity reads its filter, which lasts as long as something does.
  return onActivity ? (
    <ActivityRequestsNotice count={count} />
  ) : (
    <RequestsNotice count={count} />
  );
};

type RequestsNoticeProps = Readonly<{ readonly count: ExternalRequestsCount }>;

const ActivityRequestsNotice = ({ count }: RequestsNoticeProps) =>
  useAtomValue(activityShownFilterAtom) === "pending" ? null : (
    <RequestsNotice count={count} />
  );

const RequestsNotice = ({
  count: { pending, ready, total },
}: RequestsNoticeProps) => {
  const { i18n, t } = useTranslation();
  const navigation = useWidgetNavigate();
  const counted = (count: number) => ({
    count,
    formatted: formatCompactNumber(count, i18n.language),
  });
  const parts = [
    ...(pending > 0
      ? [t("activity.external.banner_pending", counted(pending))]
      : []),
    ...(ready > 0 ? [t("activity.external.banner_ready", counted(ready))] : []),
  ];

  return (
    <Notice
      tone="info"
      testId="external-requests-banner"
      title={t("activity.external.banner_title", counted(total))}
      action={
        <Button
          size="sm"
          onClick={() =>
            void navigation.push(
              filteredActivityRoute.build({ filter: "pending" })
            )
          }
        >
          {t("activity.external.banner_view")}
        </Button>
      }
    >
      {parts.join(" · ")}
    </Notice>
  );
};
