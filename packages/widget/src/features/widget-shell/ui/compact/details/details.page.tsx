import type { ReactNode } from "react";
import { Outlet } from "react-router";

import { Stack } from "../../../../../ui/index";
import { DetailsTabs } from "./components/tabs";

/**
 * The Compact Layout's tabbed pages: a notice about the wallet, if any, and
 * the tabs, over the selected tab's page.
 */
export const Details = ({
  notice,
  pendingActionsCount,
}: Readonly<{
  readonly notice?: ReactNode;
  readonly pendingActionsCount: number;
}>) => (
  <Stack grow gap={16}>
    {notice}
    <DetailsTabs pendingActionsCount={pendingActionsCount} />
    <Stack grow>
      <Outlet />
    </Stack>
  </Stack>
);
