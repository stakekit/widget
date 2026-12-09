import { describe, expect, it } from "vitest";

import { splitCss } from "../../vite/split-css.ts";

describe("splitCss", () => {
  it("moves token defaults to :host and drops what no shadow tree matches", () => {
    const { shadow } = splitCss(`
      :root, .sk-dark-theme { --sk-accent: #4a60ff; }
      .skx1.sky2:root { --sk-accent: #8f9bff; }
      html body button { all: unset; }
      .skabc12 { color: var(--sk-accent); }
    `);

    expect(shadow).toContain(":host, .sk-dark-theme { --sk-accent: #4a60ff; }");
    expect(shadow).not.toContain(":root");
    expect(shadow).toContain("button { all: unset; }");
    expect(shadow).not.toContain("html");
    expect(shadow).toContain(".skabc12 { color: var(--sk-accent); }");
  });

  it("returns @property and @font-face as the page part", () => {
    const { shadow, page } = splitCss(`
      @property --x-opacity { syntax: "<number>"; inherits: false; initial-value: 1; }
      @property --x-any { syntax: "*"; inherits: true; }
      @font-face { font-family: "Widget Sans"; src: local("Arial"); }
      .skabc12 { opacity: var(--x-opacity); }
    `);

    expect(page.properties).toEqual([
      {
        name: "--x-opacity",
        syntax: "<number>",
        inherits: false,
        initialValue: "1",
      },
      { name: "--x-any", syntax: "*", inherits: true },
    ]);
    expect(page.fontFaces).toBe(
      '@font-face { font-family: "Widget Sans"; src: local("Arial"); }'
    );
    expect(shadow.trim()).toBe(".skabc12 { opacity: var(--x-opacity); }");
  });
});
