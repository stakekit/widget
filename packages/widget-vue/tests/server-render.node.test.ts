import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";

import { YieldWidget } from "../src/index.ts";

describe("YieldWidget on a server", () => {
  it("renders the bare element with its slot content, for the browser to define", async () => {
    const html = await renderToString(
      createSSRApp({
        render: () =>
          h(
            YieldWidget,
            { apiKey: "key", layout: "dashboard" },
            { footer: () => h("button", { type: "button" }, "Contact support") }
          ),
      })
    );

    expect(html).toBe(
      '<yield-widget><div slot="footer" style="display: contents"><button type="button">Contact support</button></div></yield-widget>'
    );
  });
});
