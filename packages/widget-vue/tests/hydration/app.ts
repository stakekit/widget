/**
 * The app the hydration test renders on the server and hydrates in the
 * browser: the same component tree on both sides, as Nuxt has it.
 */
import type { YieldWidgetEventDetails } from "@stakekit/widget";
import { createSSRApp, h } from "vue";

import { YieldWidget } from "../../src/index.ts";

export const appearance = { colorScheme: "dark" } as const;

export const createApp = (
  onConfigError: (detail: YieldWidgetEventDetails["configError"]) => void
) =>
  createSSRApp({
    render: () => h(YieldWidget, { apiKey: "key", appearance, onConfigError }),
  });
