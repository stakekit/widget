// Defines <yield-widget> on import, before Angular renders it.
import "@stakekit/widget/define";
import { bootstrapApplication } from "@angular/platform-browser";

import { App } from "./app";

bootstrapApplication(App).catch((error: unknown) => {
  console.error(error);
});
