import type { ReactNode } from "react";

import type { YieldCategory } from "../../../domain/earn/contract";
import { ExternalRequestsBanner } from "../../../features/activity/composition";
import {
  DashboardHeader,
  ShellFrame,
} from "../../../features/widget-shell/composition";
import { Stack } from "../../../ui/index";
import { DashboardTabs } from "./dashboard-tabs";

/**
 * The Dashboard Layout's frame: the tabs with the wallet controls at the end
 * of their row and any notice about its External Requests below, over the
 * page. Where both do not fit, the controls wrap under the tabs.
 */
export const DashboardShell = ({
  children,
  pendingYieldCategory,
}: {
  readonly children: ReactNode;
  readonly pendingYieldCategory: YieldCategory | null;
}) => (
  <ShellFrame
    header={
      <Stack gap={16}>
        <DashboardTabs
          pendingYieldCategory={pendingYieldCategory}
          trailing={<DashboardHeader />}
        />
        <ExternalRequestsBanner />
      </Stack>
    }
  >
    {children}
  </ShellFrame>
);
