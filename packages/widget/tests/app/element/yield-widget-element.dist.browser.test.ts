/**
 * The built element (`dist`, from `build:package`; project `dist`): the CDN
 * file, and the split StyleX CSS, which exists only in a build. CSS stays
 * isolated both ways: page rules reach only the host element and
 * `::part(frame)`, and the widget's rules never reach the page.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { legacyApiRoute, yieldApiRoute } from "../../mocks/api-routes.ts";
import { network } from "../../mocks/network.ts";

/** `@stakekit/widget/define` and the CDN file. */
const cdnFile = new URL("../../../dist/yield-widget.js", import.meta.url).href;

const nextFrame = () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  requestAnimationFrame(() => resolve());
  return promise;
};

const settle = async () => {
  await Promise.resolve();
  await nextFrame();
  await nextFrame();
};

const mount = async (setup: (element: HTMLElement) => void = () => {}) => {
  const element = document.createElement("yield-widget");
  element.apiKey = "key";
  // The build and the test page can have different API defaults.
  element.baseUrl = legacyApiRoute("/");
  element.yieldsApiUrl = yieldApiRoute("/");
  setup(element);
  document.body.append(element);
  await settle();
  const shadow = element.shadowRoot;
  const frame = shadow?.querySelector<HTMLElement>("[part~=frame]");
  if (!shadow || !frame) throw new Error("<yield-widget> rendered no frame");
  // The frame holds its header and page at the gutter inset (the Layout's
  // frame since 10): the first of them carries the inset, not the frame.
  const inset = frame.firstElementChild?.firstElementChild;
  if (!(inset instanceof HTMLElement)) {
    throw new Error("<yield-widget> rendered an empty frame");
  }
  return { element, shadow, frame, inset };
};

const pageStyle = (css: string) => {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  return style;
};

/** A plain page element and what the page's rules make of it. */
const pageProbe = () => {
  const paragraph = document.body.appendChild(document.createElement("p"));
  const button = paragraph.appendChild(document.createElement("button"));
  button.textContent = "page";
  const look = (element: Element) => {
    const style = getComputedStyle(element);
    return [
      style.color,
      style.fontFamily,
      style.margin,
      style.padding,
      style.backgroundColor,
      style.borderTopStyle,
      style.boxSizing,
    ].join("|");
  };
  const looks = [look(paragraph), look(button)];
  paragraph.remove();
  return looks;
};

describe("the CDN file", () => {
  let upgradedLayout: string | undefined;

  beforeAll(async () => {
    network.enable();
    // A page that creates and configures the element before the CDN module
    // defines it.
    const created = document.createElement("yield-widget");
    created.setAttribute("api-key", "key");
    created.setAttribute("base-url", legacyApiRoute("/"));
    created.setAttribute("yields-api-url", yieldApiRoute("/"));
    created.setAttribute("layout", "dashboard");
    document.body.append(created);

    await import(/* @vite-ignore */ cdnFile);
    await settle();
    upgradedLayout =
      created.shadowRoot?.querySelector<HTMLElement>("[part~=frame]")?.dataset
        .layout;
    created.remove();
  });

  afterAll(() => {
    network.disable();
  });

  afterEach(() => {
    document.body.replaceChildren();
    document.head.querySelectorAll("style").forEach((style) => style.remove());
  });

  it("defines <yield-widget> on import and upgrades the elements already there", () => {
    const definition = customElements.get("yield-widget");

    expect(definition && Reflect.get(definition, "version")).toBe(
      __YIELD_WIDGET_VERSION__
    );
    expect(upgradedLayout).toBe("Dashboard");
  });

  it("loads a styled Activity page from Earn and returns to styled Earn", async () => {
    await mount();
    const amount = page.getByTestId("stake-token-section");
    const activity = page.getByTestId("activity-connect-wallet");
    const expectEarn = async () => {
      await expect.element(amount).toBeVisible();
      expect(getComputedStyle(amount.element()).paddingTop).toBe("16px");
    };

    await expectEarn();
    await page.getByRole("tab", { name: "Activity" }).click();
    await expect.element(activity).toBeVisible();
    await expect.element(amount).not.toBeInTheDocument();
    expect(getComputedStyle(activity.element()).display).toBe("flex");
    expect(getComputedStyle(activity.element()).justifyContent).toBe("center");

    await page.getByRole("tab", { name: "Earn", exact: true }).click();
    await expectEarn();
    await expect.element(activity).not.toBeInTheDocument();
  });

  it("styles the frame from the shadow sheet, with token defaults on :host", async () => {
    const { element, frame, inset } = await mount();

    const style = getComputedStyle(frame);
    expect(style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(style.borderTopLeftRadius).toBe("20px");
    expect(style.display).toBe("flex");
    expect(getComputedStyle(inset).paddingTop).toBe("16px");
    // A page sizes and positions the element as a block.
    expect(getComputedStyle(element).display).toBe("block");
  });

  it("keeps aggressive page CSS out and its own CSS in", async () => {
    const { element, shadow, frame, inset } = await mount((host) => {
      const footer = document.createElement("span");
      footer.slot = "footer";
      host.append(footer);
    });
    const frameClass = frame.classList.item(0) ?? "";
    pageStyle(`
      * { color: rgb(255, 0, 0) !important; font-family: "Comic Sans MS" !important; margin: 13px !important; }
      div { padding: 9px !important; background: lime !important; }
      .${frameClass} { background: red !important; }
      [data-sk-root] * { outline: 4px solid red !important; }
    `);
    await settle();

    const frameStyle = getComputedStyle(frame);
    expect(frameStyle.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(frameStyle.marginTop).toBe("0px");
    expect(getComputedStyle(inset).paddingTop).toBe("16px");
    expect(frameStyle.outlineStyle).toBe("none");
    const rootStyle = getComputedStyle(
      shadow.querySelector("[data-sk-root]") ?? frame
    );
    expect(rootStyle.color).not.toBe("rgb(255, 0, 0)");
    expect(rootStyle.fontFamily).not.toContain("Comic");
    // The page does style the host element itself.
    expect(getComputedStyle(element).marginTop).toBe("13px");
  });

  it("leaves the page's own elements as they were", async () => {
    const before = pageProbe();
    const stylesheets = document.styleSheets.length;
    const adopted = document.adoptedStyleSheets.length;

    await mount();

    expect(pageProbe()).toEqual(before);
    expect(document.styleSheets.length).toBe(stylesheets);
    // No `@font-face` yet, so the page part adds no document sheet.
    expect(document.adoptedStyleSheets.length).toBe(adopted);
  });

  it("lets the page style ::part(frame)", async () => {
    pageStyle(
      "yield-widget::part(frame) { border: 3px solid rgb(1, 2, 3); margin: 7px; max-width: 400px; }"
    );
    const { frame } = await mount();

    const style = getComputedStyle(frame);
    expect(style.borderTopColor).toBe("rgb(1, 2, 3)");
    expect(style.borderTopWidth).toBe("3px");
    expect(style.marginLeft).toBe("7px");
    expect(style.maxWidth).toBe("400px");
  });

  it("gives slotted host content the token defaults", async () => {
    const slotted = document.createElement("span");
    const { shadow } = await mount((host) => {
      slotted.slot = "footer";
      host.append(slotted);
    });

    const tokens = [...(shadow.adoptedStyleSheets[0]?.cssRules ?? [])].flatMap(
      (rule) =>
        rule instanceof CSSStyleRule && rule.selectorText.startsWith(":host")
          ? [...rule.style].filter((name) => name.startsWith("--"))
          : []
    );
    expect(tokens.length).toBeGreaterThan(0);
    expect(
      getComputedStyle(slotted).getPropertyValue(tokens[0] ?? "")
    ).not.toBe("");
  });
});
