/** The props the hydration test renders on the server and hydrates with. */
import type { YieldWidgetProps } from "../../src/props.ts";

export const props = {
  apiKey: "key",
  appearance: { colorScheme: "dark" },
  id: "earn",
} as const satisfies YieldWidgetProps;
