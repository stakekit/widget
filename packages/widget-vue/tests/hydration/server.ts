/** Loaded in Node by the `renderOnServer` browser command. */
import { renderToString } from "vue/server-renderer";

import { createApp } from "./app.ts";

// Events never fire on a server.
export const render = (): Promise<string> =>
  renderToString(createApp(() => {}));
