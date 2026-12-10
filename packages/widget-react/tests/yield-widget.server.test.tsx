import { version } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { YieldWidget } from "../src/index.tsx";

declare const __REACT_MAJOR__: string;

/**
 * Server rendering, as a Next.js client component renders: Node, no DOM. The
 * module loads, and the element renders on the client only.
 */
it(`renders nothing on the server, quietly, on React ${__REACT_MAJOR__}`, () => {
  expect(version.split(".")[0]).toBe(__REACT_MAJOR__);
  expect(globalThis.customElements).toBeUndefined();
  const consoleError = vi.spyOn(console, "error");

  const html = renderToString(
    <YieldWidget
      apiKey="key"
      appearance={{ colorScheme: "dark" }}
      footer={<button type="button">Contact support</button>}
    />
  );

  expect(html).toBe("");
  expect(consoleError).not.toHaveBeenCalled();
});
