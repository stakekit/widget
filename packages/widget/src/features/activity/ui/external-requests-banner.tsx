import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useTranslation } from "react-i18next";

import { widgetRoutes } from "../../../services/navigation/widget-routes";
import { Button, Notice } from "../../../ui/index";
import {
  useWidgetNavigate,
  useWidgetRoutePrefixMatch,
} from "../../navigation/index";
import { externalRequestsCountAtom } from "../state/external-requests";
import { setActivityPageFilterAtom } from "../state/page";
import { activityFilterAtom } from "../state/page-resources";

/**
 * The count of the wallet's External Requests, over the shell's tab pages:
 * those the host still holds and those ready to continue. Viewing them opens
 * Activity's Pending filter. Nothing shows while there are none, or while
 * that filter already shows them.
 */
export const ExternalRequestsBanner = () => {
  const { t } = useTranslation();
  const navigation = useWidgetNavigate();
  const count = useAtomValue(externalRequestsCountAtom);
  const filter = useAtomValue(activityFilterAtom);
  const selectFilter = useAtomSet(setActivityPageFilterAtom);
  const onActivity = useWidgetRoutePrefixMatch(widgetRoutes.activity) !== null;

  if (count === null || (onActivity && filter === "pending")) return null;

  const { pending, ready, total } = count;
  const parts = [
    ...(pending > 0
      ? [t("activity.external.banner_pending", { count: pending })]
      : []),
    ...(ready > 0
      ? [t("activity.external.banner_ready", { count: ready })]
      : []),
  ];

  return (
    <Notice
      tone="info"
      testId="external-requests-banner"
      title={t("activity.external.banner_title", { count: total })}
      action={
        <Button
          size="sm"
          onClick={() => {
            selectFilter("pending");
            void navigation.push(widgetRoutes.activity.build());
          }}
        >
          {t("activity.external.banner_view")}
        </Button>
      }
    >
      {parts.join(" · ")}
    </Notice>
  );
};
