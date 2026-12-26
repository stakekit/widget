import plugin from "../../../scripts/oxlint/design-system-plugin.ts";
import { root, ruleRunner, tester } from "./rule-tester.ts";

const run = ruleRunner(plugin.rules);

const feature = `${root}src/features/earn/components/page.ts`;
const part = `${root}src/ui/parts/button.ts`;

run("no-html-element-outside-design-system", {
  filename: feature,
  message:
    "Only the Design System draws elements with `h.*`. Compose a part from the Design System (`src/ui/index.ts`); if none fits, extend the Design System instead of working around it.",
  valid: [
    "const view = Button(h, { label, onPress: Submitted() })",
    'const label = h.text("Stake")',
    "const busy = h.isRunning(Submit)",
    "const element = props.div",
    "const svg = icons.svg",
  ],
  invalid: [
    "const view = h.div.children(label)",
    'const view = h.button.attr("type", "submit")',
    "const view = h.input",
    "const icon = h.svg.children(path)",
    'const custom = h.el("sk-thing")',
    "const label = h.svgText",
  ],
  outOfScope: [
    part,
    `${root}src/ui/index.ts`,
    `${root}tests/features/earn/page.test.ts`,
  ],
});

tester.run(
  "no-html-element-outside-design-system in Layouts and the root",
  plugin.rules["no-html-element-outside-design-system"],
  {
    valid: [],
    invalid: ["src/layouts/compact/shell.ts", "src/app/root.ts"].map(
      (file) => ({
        code: "const view = h.div",
        filename: `${root}${file}`,
        errors: 1,
      })
    ),
  }
);

run("no-class-name-or-style-outside-design-system", {
  filename: feature,
  message:
    "Only the Design System applies classes and styles (`.class`, `.style`, `sx`). Choose a Design System option (a tone, size, variant or spacing value); if none fits, extend the Design System instead of styling the screen.",
  valid: [
    'const view = Button(h, { tone: "danger", size: "md" })',
    'const node = part.attr("data-testid", "stake")',
    'const node = part.attrs({ "data-testid": "stake", title })',
    "const classes = props.class",
  ],
  invalid: [
    'const node = part.class("x")',
    "const node = part.style({ color })",
    'const node = part.attr("class", "x")',
    "const node = part.attr('Style', value)",
    'const node = part.attrs({ class: "x" })',
    'const node = part.attrs({ "style": value })',
    "const node = part.pipe(sx(styles.root))",
  ],
  outOfScope: [part, `${root}tests/features/earn/page.test.ts`],
});

run("no-color-literal-in-design-system", {
  filename: part,
  message:
    "Design System parts read colors from Color Roles (`tokens/color.stylex.ts`), never from color literals. Add or derive a Color Role in the token definitions when none fits; brand artwork lives in `ui/artwork/`.",
  valid: [
    "const styles = stylex.create({ root: { color: color.text, backgroundColor: color.surface } })",
    'const styles = stylex.create({ root: { borderColor: "transparent", color: "currentColor" } })',
    'const styles = stylex.create({ root: { color: "inherit" } })',
    'const label = "red"',
    'const anchor = "https://yield.xyz/docs#fees"',
    'const icon = h.path.attr("fill", "currentColor")',
    'const tone = { danger: "danger", success: "success" }',
    'const icon = h.path.attr("d", "white")',
  ],
  invalid: [
    'const styles = stylex.create({ root: { color: "#FFF" } })',
    'const styles = stylex.create({ root: { color: "#4A60FF" } })',
    'const styles = stylex.create({ root: { color: { default: "#4a60ff80", ":hover": color.text } } })',
    'const styles = stylex.create({ root: { backgroundColor: "rgb(0 0 0 / 0.5)" } })',
    'const styles = stylex.create({ root: { backgroundColor: "rgba(0, 0, 0, 0.5)" } })',
    'const styles = stylex.create({ root: { color: "hsl(230 100% 65%)" } })',
    'const styles = stylex.create({ root: { color: "oklch(0.6 0.2 260)" } })',
    'const styles = stylex.create({ root: { boxShadow: "0 0 0 1px #2C2C31" } })',
    'const styles = stylex.create({ root: { color: "white" } })',
    'const styles = stylex.create({ root: { color: { default: "Red", ":hover": color.text } } })',
    'const spin = stylex.keyframes({ from: { color: "black" } })',
    'const icon = h.path.attr("fill", "#000")',
    'const icon = h.circle.attr("stroke", "white")',
    'const stop = h.stop.attr("stop-color", "black")',
    'const shadow = `0 0 0 1px ${"#fff"}`',
    "const ring = `0 0 0 2px rgba(0,0,0,.2)`",
  ],
  outOfScope: [
    `${root}src/ui/tokens/color.stylex.ts`,
    `${root}src/ui/artwork/logo.ts`,
    {
      code: 'const theme = stylex.createTheme(vars, { text: "#fff" })',
      filename: `${root}src/ui/theme/color-schemes.ts`,
    },
    feature,
  ],
});

const rawDesignValueMessage =
  "Design System styles read sizes, type, radii, shadows, layers and durations from tokens, never from raw values. Use the matching token or add one to the token definitions (`ui/tokens/`).";

run("no-raw-design-value", {
  filename: part,
  message: rawDesignValueMessage,
  valid: [
    "const styles = stylex.create({ root: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: fontWeight.semibold } })",
    "const styles = stylex.create({ root: { borderRadius: radius.control, boxShadow: elevation.raised, zIndex: layer.overlay } })",
    "const styles = stylex.create({ root: { transitionDuration: motion.fast, animationDuration: motion.spin } })",
    "const styles = stylex.create({ root: { margin: 0, paddingBlock: 0, flexShrink: 0, flexGrow: 1, opacity: 0.5, order: 2 } })",
    'const styles = stylex.create({ root: { width: "100%", height: "1em", transform: "rotate(360deg)" } })',
    'const styles = stylex.create({ root: { boxShadow: "none", zIndex: "auto", lineHeight: "normal", fontSize: "inherit" } })',
    'const styles = stylex.create({ root: { gap: space[8], ":hover": { opacity: 0.8 } } })',
    'const styles = stylex.create({ root: { animationIterationCount: "infinite", gridColumnStart: 2 } })',
    'const styles = stylex.create({ root: { borderWidth: borderWidth.thin, transitionDuration: "0ms" } })',
    'const styles = stylex.create({ root: { width: "100vw", maxHeight: "100vh", height: "1em", minWidth: "1.0em" } })',
    "const styles = stylex.create({ root: { width: `min(${size.dialog}, calc(100vw - 2 * ${size.inset}))` } })",
    "const styles = stylex.create({ root: { borderRadius: { default: 0, [stylex.when.ancestor('[data-sk-tabs-indicator=\"pill\"]', presentationMarker)]: radius.pill } } })",
    // Keys and `stylex.when` arguments are selectors, not values.
    'const styles = stylex.create({ root: { width: { default: "100%", "@container (min-width: 400px)": "50%" } } })',
    'const styles = stylex.create({ root: { width: { default: "100%", [stylex.when.ancestor(\'[data-gap="4px"]\')]: "50%" } } })',
    "const size = 16",
    'const delay = "200ms"',
    "const offset = { top: 12 }",
    "const styles = stylex.create({ root: { boxShadow: { default: null, ':hover': elevation.raised } } })",
  ],
  invalid: [
    "const styles = stylex.create({ root: { borderWidth: 1 } })",
    "const styles = stylex.create({ root: { padding: 12 } })",
    "const styles = stylex.create({ root: { marginTop: -4 } })",
    'const styles = stylex.create({ root: { width: "24px" } })',
    'const styles = stylex.create({ root: { padding: "0 0.5px" } })',
    "const styles = stylex.create({ root: { fontSize: 14 } })",
    'const styles = stylex.create({ root: { fontSize: "1rem" } })',
    "const styles = stylex.create({ root: { fontWeight: 600 } })",
    'const styles = stylex.create({ root: { fontWeight: "bold" } })',
    "const styles = stylex.create({ root: { lineHeight: 1.5 } })",
    'const styles = stylex.create({ root: { borderRadius: "50%" } })',
    "const styles = stylex.create({ root: { borderTopLeftRadius: 8 } })",
    'const styles = stylex.create({ root: { boxShadow: "0 1px 2px var(--shadow)" } })',
    "const styles = stylex.create({ root: { zIndex: 10 } })",
    'const styles = stylex.create({ root: { transitionDuration: "200ms" } })',
    'const styles = stylex.create({ root: { animationDuration: "1s" } })',
    'const styles = stylex.create({ root: { transition: "opacity 0.2s ease" } })',
    'const styles = stylex.create({ root: { width: { default: 320, "@container (min-width: 400px)": "100%" } } })',
    'const styles = stylex.create({ root: { fontSize: { default: fontSize.body, ":hover": 16 } } })',
    'const pulse = stylex.keyframes({ "50%": { transform: "translateY(4px)" } })',
    "const styles = stylex.create({ marker: (left: number) => ({ left, width: 4 }) })",
    "const styles = stylex.create({ root: { gap: space[8], padding: 6 } })",
    'const styles = stylex.create({ root: { padding: "1rem" } })',
    'const styles = stylex.create({ root: { width: "2rem" } })',
    'const styles = stylex.create({ root: { gap: "0.5em" } })',
    'const styles = stylex.create({ root: { height: "2em" } })',
    'const styles = stylex.create({ root: { width: "50vw" } })',
    'const styles = stylex.create({ root: { maxHeight: "80vh" } })',
    'const styles = stylex.create({ root: { maxWidth: "60ch" } })',
    'const styles = stylex.create({ root: { width: "calc(100vw - 1rem)" } })',
    "const styles = stylex.create({ root: { boxShadow: `0 0 0 ${borderWidth.thin}` } })",
  ],
  outOfScope: [
    `${root}src/ui/tokens/space.stylex.ts`,
    `${root}src/ui/theme/appearance-presets.ts`,
    `${root}src/ui/artwork/logo.ts`,
    feature,
  ],
});

tester.run(
  "no-raw-design-value per value",
  plugin.rules["no-raw-design-value"],
  {
    valid: [],
    invalid: [
      {
        code: "const styles = stylex.create({ root: { outlineOffset: 2, outlineWidth: 2 } })",
        filename: part,
        errors: [
          { message: rawDesignValueMessage },
          { message: rawDesignValueMessage },
        ],
      },
    ],
  }
);

const test = `${root}tests/ui/theme-root.browser.test.ts`;

run("known-sk-attribute", {
  filename: part,
  message:
    "`data-sk-*` attributes and their values come from `skAttributes` (`ui/sk-attributes.ts`), and this one is not there. Fix the name or value, or add it to the list.",
  valid: [
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-sk-surface-style=\"elevated\"]', presentationMarker)]: color.muted } } })",
    "const styles = stylex.create({ root: { flexDirection: { default: 'column', [stylex.when.ancestor('[data-sk-split]', splitMarker)]: 'row' } } })",
    'const frame = h.div.attr("data-sk-frame", "")',
    'const root = h.div.attr("data-sk-root", "").attr("data-sk-tabs-indicator", tabsIndicator)',
    'const root = h.div.attrs({ "data-sk-surface-style": surfaceStyle })',
    'const root = h.div.attrs({ "data-sk-tabs-indicator": "pill" })',
    'const root = h.div.attr("data-sk-tabs-indicator", `pill`)',
    'const root = h.div.attr("data-sk-tabs-indicator", `${tabsIndicator}`)',
    'element.toggleAttribute("data-sk-split", true)',
    "const boundary = '[role=\"dialog\"], [data-sk-frame]'",
    "const selector = `:scope > [data-sk-root]`",
    "const pill = '[data-sk-tabs-indicator=\"pill\"]'",
    'const label = "data-skip"',
    'const note = "Filter data-sk-* attributes"',
  ],
  invalid: [
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-sk-surface-styles=\"elevated\"]', presentationMarker)]: color.muted } } })",
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-sk-surface-style=\"elevate\"]', presentationMarker)]: color.muted } } })",
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-sk-tabs-indicator=pil]', presentationMarker)]: color.muted } } })",
    'const frame = h.div.attr("data-sk-frame", "yes")',
    'const root = h.div.attr("data-sk-surface-style", "raised")',
    'const root = h.div.attrs({ "data-sk-tabs-indicator": "pil" })',
    'const root = h.div.attr("data-sk-tabs-indicator", `pil`)',
    'element.toggleAttribute("data-sk-spilt", true)',
    'const root = anchor.closest("[data-sk-rot]")',
    "const selector = `:scope > [data-sk-roots]`",
    "const selector = `[data-sk-${name}]`",
    "const split = '[data-sk-split=\"true\"]'",
    "const root = anchor.closest('[data-sk-root_typo]')",
    "const root = anchor.closest('[data-sk-Root]')",
    "const pill = '[data-sk-tabs-indicator~=pil]'",
    "const frame = anchor.closest('[data-sk-frme*=\"x\"]')",
  ],
  outOfScope: [
    `${root}src/generated/api.ts`,
    {
      code: 'element.toggleAttribute("data-sk-spilt", true)',
      filename: `${root}tests/scripts/oxlint/design-system-plugin.test.ts`,
    },
  ],
});

tester.run("known-sk-attribute in tests", plugin.rules["known-sk-attribute"], {
  valid: [
    {
      code: 'expect(root?.getAttribute("data-sk-tabs-indicator")).toBe("pill")',
      filename: test,
    },
  ],
  invalid: [
    {
      code: 'expect(root?.getAttribute("data-sk-tab-indicator")).toBe("pill")',
      filename: test,
      errors: 1,
    },
  ],
});

run("sk-attribute-marker", {
  filename: part,
  message:
    "A `stylex.when` condition on a `data-sk-*` attribute names the marker of the element that carries it, as `skAttributes` lists (`ui/sk-attributes.ts`); any other marker never matches.",
  valid: [
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-sk-tabs-indicator=\"pill\"]', presentationMarker)]: color.muted } } })",
    "const styles = stylex.create({ root: { flexDirection: { default: 'column', [stylex.when.ancestor('[data-sk-split]', splitMarker)]: 'row' } } })",
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor(':hover')]: color.muted } } })",
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-open]', disclosureMarker)]: color.muted } } })",
  ],
  invalid: [
    "const styles = stylex.create({ root: { flexDirection: { default: 'column', [stylex.when.ancestor('[data-sk-split]', presentationMarker)]: 'row' } } })",
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-sk-surface-style=\"outlined\"]', splitMarker)]: color.muted } } })",
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.ancestor('[data-sk-tabs-indicator=\"pill\"]')]: color.muted } } })",
    "const styles = stylex.create({ root: { color: { default: color.text, [stylex.when.descendant('[data-sk-split]', markers.split)]: color.muted } } })",
  ],
  outOfScope: [`${root}tests/scripts/oxlint/design-system-plugin.test.ts`],
});
