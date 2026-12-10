import { render } from "svelte/server";
import { expect, it } from "vitest";

import { YieldWidget } from "../src/index.ts";

it("renders the bare element on a server, with no configuration in the markup", () => {
  const { body } = render(YieldWidget, {
    props: { apiKey: "secret", layout: "dashboard", id: "earn" },
  });

  expect(body).toContain('<yield-widget id="earn">');
  expect(body).not.toContain("secret");
});
