import type { ReactNode } from "react";

import { Stack } from "../../../../../ui/index";

/**
 * One side of the position details split view: its actions or its facts,
 * 16px apart, the gap between the right side's cards. It fills the pane as
 * a column, so what grows in it reaches the pane's foot.
 */
export const PositionDetailsPane = ({
  children,
}: {
  readonly children: ReactNode;
}) => (
  <Stack grow gap={16}>
    {children}
  </Stack>
);
