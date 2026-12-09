/**
 * Design System rules (ADR draft 0015): outside `ui/`, nothing draws
 * elements with `h.*` or styles them (`.class`, `.style`, `sx`); inside it,
 * styles read colors and design values from tokens; everywhere, `data-sk-*`
 * attributes come from `skAttributes`. Rewritten from the old package's rules
 * for Effect UI's `h` builders.
 *
 * Like the reference console's markup rules, a builder is recognised by the
 * convention that every view receives Effect UI's element helper as `h`.
 */
import { Html } from "effect/ui/html";

import {
  isKnownSkAttributeReference,
  skAttributeMarker,
  skAttributeReferences,
  unknownSkAttributeReferences,
} from "../styles/sk-attribute-references.ts";
import {
  excluding,
  type FileScope,
  hasAncestor,
  isMemberPath,
  memberName,
  memberPath,
  type Node,
  type Rule,
  scopedRule,
  sourceAndTestFiles,
  sourceFiles,
} from "./rule.ts";

/** Everything in `src` outside the Design System. */
const outsideDesignSystem: FileScope = excluding(sourceFiles, ["src/ui/**"]);

/** Design System parts outside token definitions and artwork. */
const designSystemStyleFiles: FileScope = {
  files: ["src/ui/**"],
  ignores: [
    "src/ui/tokens/**",
    "src/ui/theme/color-schemes.ts",
    "src/ui/theme/appearance-presets.ts",
    "src/ui/artwork/**",
  ],
};

const stylexDefinitions: Record<string, true> = {
  "stylex.create": true,
  "stylex.keyframes": true,
  "stylex.createTheme": true,
  "stylex.defineVars": true,
  "stylex.defineConsts": true,
  "stylex.firstThatWorks": true,
  "stylex.viewTransitionClass": true,
  "stylex.positionTry": true,
};

const isStylexDefinition = (node: Node): boolean =>
  node.type === "CallExpression" &&
  isMemberPath(node.callee, stylexDefinitions);

/** `stylex.when.*(…)`, whose arguments are selectors, not values. */
const isStylexWhen = (node: Node): boolean =>
  node.type === "CallExpression" &&
  node.callee.type === "MemberExpression" &&
  memberPath(node.callee.object) === "stylex.when";

const isString = (node: Node): node is Node & { value: string } =>
  node.type === "Literal" && typeof node.value === "string";

/** An object literal's `key: value` entry, not a shorthand, method or pattern. */
const isPair = (node: Node): node is Node & { type: "Property" } =>
  node.type === "Property" &&
  node.parent.type === "ObjectExpression" &&
  node.kind === "init" &&
  !node.method &&
  !node.shorthand;

/** Whether `node` is a pair whose key, quoted or not, matches `pattern`. */
const isPairKeyed = (node: Node, pattern: RegExp): boolean => {
  if (!isPair(node) || node.computed) {
    return false;
  }
  const { key } = node;
  return (
    (key.type === "Identifier" && pattern.test(key.name)) ||
    (key.type === "Literal" && pattern.test(key.raw ?? ""))
  );
};

/** The cooked text of each string or template literal part. */
const literalTexts = (node: Node): ReadonlyArray<string> => {
  if (isString(node)) {
    return [node.value];
  }
  return node.type === "TemplateLiteral"
    ? node.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw)
    : [];
};

/**
 * The element names on Effect UI's `h`: every container, void and SVG tag,
 * with SVG's `text` as `svgText` (`h.text` makes a text node), and `h.el` for
 * any other tag. Other members of `h` (`text`, `isRunning`, …) draw nothing.
 */
const elementNames: Record<string, true> = Object.fromEntries(
  [
    ...Html.containerTags,
    ...Html.voidTags,
    ...Html.svgTags.map((tag) => (tag === "text" ? "svgText" : tag)),
    "el",
  ].map((name) => [name, true])
);

/** Features, Layouts and the root draw no HTML or SVG elements. */
const noHtmlElementOutsideDesignSystem: Rule = scopedRule(
  outsideDesignSystem,
  (context) => {
    const message =
      "Only the Design System draws elements with `h.*`. Compose a part from the Design System (`src/ui/index.ts`); if none fits, extend the Design System instead of working around it.";
    return {
      MemberExpression(node) {
        if (
          node.object.type === "Identifier" &&
          node.object.name === "h" &&
          elementNames[memberName(node) ?? ""] === true
        ) {
          context.report({ node, message });
        }
      },
    };
  }
);

/** The text of a string or substitution-free template literal, lowercased. */
const staticName = (node: Node | undefined): string | undefined => {
  if (node?.type === "Literal" && typeof node.value === "string") {
    return node.value.toLowerCase();
  }
  return node?.type === "TemplateLiteral" && node.expressions.length === 0
    ? node.quasis[0]?.value.cooked?.toLowerCase()
    : undefined;
};

const stylingAttributes: Record<string, true> = { class: true, style: true };

/** `attrs({ class: … })` or `attrs({ "style": … })`. */
const setsStylingAttribute = (node: Node | undefined): boolean =>
  node?.type === "ObjectExpression" &&
  node.properties.some(
    (property) =>
      property.type === "Property" &&
      !property.computed &&
      stylingAttributes[
        property.key.type === "Identifier"
          ? property.key.name.toLowerCase()
          : (staticName(property.key) ?? "")
      ] === true
  );

/** Features, Layouts and the root pass no classes or styles. */
const noClassNameOrStyleOutsideDesignSystem: Rule = scopedRule(
  outsideDesignSystem,
  (context) => {
    const message =
      "Only the Design System applies classes and styles (`.class`, `.style`, `sx`). Choose a Design System option (a tone, size, variant or spacing value); if none fits, extend the Design System instead of styling the screen.";
    return {
      CallExpression(node) {
        const { callee } = node;
        const method = memberName(callee);
        const [first] = node.arguments;
        if (
          (callee.type === "Identifier" && callee.name === "sx") ||
          (method !== undefined && stylingAttributes[method] === true) ||
          (method === "attr" &&
            stylingAttributes[staticName(first) ?? ""] === true) ||
          (method === "attrs" && setsStylingAttribute(first))
        ) {
          context.report({ node, message });
        }
      },
    };
  }
);

const colorLiterals = [
  /(?:^|[\s(,:])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/iu,
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/iu,
];

const namedColor =
  /^["'](?:aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen)["']$/iu;

const colorAttribute =
  /^(?:color|fill|stroke|stop-color|flood-color|lighting-color)$/u;

/** `.attr("fill", node)`: `node` is a color attribute's value. */
const isColorAttributeValue = (node: Node): boolean => {
  const { parent } = node;
  return (
    parent?.type === "CallExpression" &&
    memberName(parent.callee) === "attr" &&
    parent.arguments[1] === node &&
    colorAttribute.test(staticName(parent.arguments[0]) ?? "")
  );
};

/** A named color in a StyleX definition or a color attribute like `.attr("fill", "white")`. */
const isNamedColor = (node: Node): boolean =>
  node.type === "Literal" &&
  namedColor.test(node.raw ?? "") &&
  (isColorAttributeValue(node) || hasAncestor(node, isStylexDefinition));

/** Design System parts read colors from Color Roles, never from literals. */
const noColorLiteralInDesignSystem: Rule = scopedRule(
  designSystemStyleFiles,
  (context) => {
    const check = (node: Node) => {
      if (
        literalTexts(node).some((text) =>
          colorLiterals.some((pattern) => pattern.test(text))
        ) ||
        isNamedColor(node)
      ) {
        context.report({
          node,
          message:
            "Design System parts read colors from Color Roles (`tokens/color.stylex.ts`), never from color literals. Add or derive a Color Role in the token definitions when none fits; brand artwork lives in `ui/artwork/`.",
        });
      }
    };
    return { Literal: check, TemplateLiteral: check };
  }
);

const designValueProperty =
  /^["']?(?:fontSize|fontWeight|lineHeight|letterSpacing|border(?:Top|Bottom|Start|End)?(?:Left|Right|Start|End)?Radius|boxShadow|textShadow|zIndex|transition|animation|(?:transition|animation)(?:Duration|Delay))["']?$/u;

const unitlessProperty =
  /^["']?(?:flex|flexGrow|flexShrink|opacity|fillOpacity|strokeOpacity|stopOpacity|order|aspectRatio|animationIterationCount|columnCount|gridColumn(?:Start|End)?|gridRow(?:Start|End)?|scale|lineClamp|WebkitLineClamp|tabSize|widows|orphans)["']?$/u;

const cssKeyword =
  /^["']?(?:0(?:px|m?s)?|inherit|initial|unset|revert|revert-layer|none|normal|auto)["']?$/u;

/** px, rem, ch and durations; em but `1em`; vw and vh but `100vw` and `100vh`. */
const rawUnits = [
  /(?:^|[^\w.-])-?(?:[1-9]\d*(?:\.\d+)?|0?\.\d*[1-9]\d*)(?:px|rem|ch|m?s)\b/u,
  /(?:^|[^\w.-])-?(?:(?:[2-9]|1\d)\d*(?:\.\d+)?|1\.\d*[1-9]\d*|0?\.\d*[1-9]\d*)em\b/u,
  /(?:^|[^\w.-])-?(?:(?:[1-9]\d?|[2-9]\d{2}|1[1-9]\d|10[1-9]|[1-9]\d{3,})(?:\.\d+)?|100\.\d*[1-9]\d*|0?\.\d*[1-9]\d*)v[wh]\b/u,
];

const zero = /^0*\.?0*$/u;

/** A value inside a StyleX definition: not a key, not a `stylex.when` selector. */
const isStylexValue = (node: Node): boolean => {
  const { parent } = node;
  return (
    parent !== null &&
    !(isPair(parent) && !parent.computed && parent.key === node) &&
    hasAncestor(node, isStylexDefinition) &&
    !hasAncestor(node, isStylexWhen)
  );
};

const isInPairKeyed = (node: Node, pattern: RegExp): boolean =>
  hasAncestor(node, (ancestor) => isPairKeyed(ancestor, pattern));

const isNumeric = (value: unknown): boolean =>
  typeof value === "number" || typeof value === "bigint";

/** A non-zero number on a property that takes a length. */
const isRawLength = (node: Node): boolean =>
  node.type === "Literal" &&
  isNumeric(node.value) &&
  !zero.test(node.raw ?? "") &&
  !(node.parent.type === "MemberExpression" && node.parent.computed) &&
  !isInPairKeyed(node, unitlessProperty);

/** A literal font size, weight, line height, radius, shadow, layer or duration. */
const isRawDesignProperty = (node: Node): boolean =>
  (node.type === "TemplateLiteral" ||
    (node.type === "Literal" &&
      (typeof node.value === "string" || isNumeric(node.value)) &&
      !cssKeyword.test(node.raw ?? ""))) &&
  isInPairKeyed(node, designValueProperty);

/** Design System styles read design values from tokens, never raw values. */
const noRawDesignValue: Rule = scopedRule(designSystemStyleFiles, (context) => {
  const check = (node: Node) => {
    if (
      isStylexValue(node) &&
      (isRawLength(node) ||
        literalTexts(node).some((text) =>
          rawUnits.some((pattern) => pattern.test(text))
        ) ||
        isRawDesignProperty(node))
    ) {
      context.report({
        node,
        message:
          "Design System styles read sizes, type, radii, shadows, layers and durations from tokens, never from raw values. Use the matching token or add one to the token definitions (`ui/tokens/`).",
      });
    }
  };
  return { Literal: check, TemplateLiteral: check };
});

/**
 * Source and tests outside these rules' own tests, whose snippets misspell
 * attributes on purpose.
 */
const skAttributeFiles: FileScope = excluding(sourceAndTestFiles, [
  "tests/scripts/oxlint/design-system-plugin.test.ts",
]);

/** A string, or a template literal with no substitutions, as its text. */
const staticText = (node: Node): string | undefined => {
  if (isString(node)) return node.value;
  return node.type === "TemplateLiteral" && node.expressions.length === 0
    ? literalTexts(node)[0]
    : undefined;
};

/**
 * The name and value an element builder writes: `.attr("data-sk-x", value)`,
 * or a `.attrs({ "data-sk-x": value })` entry. The value is `undefined`
 * unless it is static text.
 */
const writtenAttribute = (
  node: Node
): Readonly<{ name: string; value: string | undefined }> | undefined => {
  if (
    node.type === "CallExpression" &&
    memberName(node.callee) === "attr" &&
    node.arguments[0] !== undefined
  ) {
    const name = staticText(node.arguments[0]);
    const value = node.arguments[1];
    return name === undefined
      ? undefined
      : { name, value: value === undefined ? undefined : staticText(value) };
  }
  const call = node.parent?.parent;
  if (
    isPair(node) &&
    !node.computed &&
    call?.type === "CallExpression" &&
    memberName(call.callee) === "attrs"
  ) {
    const name = node.key.type === "Literal" ? staticText(node.key) : undefined;
    return name === undefined
      ? undefined
      : { name, value: staticText(node.value) };
  }
  return undefined;
};

/** Every `data-sk-*` name and value written comes from `skAttributes`. */
const knownSkAttribute: Rule = scopedRule(skAttributeFiles, (context) => {
  const message =
    "`data-sk-*` attributes and their values come from `skAttributes` (`ui/sk-attributes.ts`), and this one is not there. Fix the name or value, or add it to the list.";
  const checkText = (node: Node) => {
    if (
      literalTexts(node).some(
        (text) => unknownSkAttributeReferences(text).length > 0
      )
    ) {
      context.report({ node, message });
    }
  };
  // `h.div.attr("data-sk-tabs-indicator", "pill")`: a known name whose
  // static value it does not list. An unknown name is a literal checkText
  // reports.
  const checkWritten = (node: Node) => {
    const written = writtenAttribute(node);
    if (
      written?.name.startsWith("data-sk-") === true &&
      unknownSkAttributeReferences(written.name).length === 0 &&
      !isKnownSkAttributeReference(written)
    ) {
      context.report({ node, message });
    }
  };
  return {
    Literal: checkText,
    TemplateLiteral: checkText,
    CallExpression: checkWritten,
    Property: checkWritten,
  };
});

/**
 * A `stylex.when` condition on a `data-sk-*` attribute names the marker of
 * the element that carries it.
 */
const skAttributeMarkerRule: Rule = scopedRule(skAttributeFiles, (context) => {
  const message =
    "A `stylex.when` condition on a `data-sk-*` attribute names the marker of the element that carries it, as `skAttributes` lists (`ui/sk-attributes.ts`); any other marker never matches.";
  return {
    CallExpression(node) {
      if (!isStylexWhen(node)) return;
      const [selector, marker] = node.arguments;
      if (selector === undefined) return;
      const markers = literalTexts(selector)
        .flatMap(skAttributeReferences)
        .flatMap((found) => skAttributeMarker(found) ?? []);
      const named = marker?.type === "Identifier" ? marker.name : undefined;
      if (markers.some((expected) => expected !== named)) {
        context.report({ node, message });
      }
    },
  };
});

export default {
  meta: { name: "design-system" },
  rules: {
    "known-sk-attribute": knownSkAttribute,
    "no-class-name-or-style-outside-design-system":
      noClassNameOrStyleOutsideDesignSystem,
    "no-color-literal-in-design-system": noColorLiteralInDesignSystem,
    "no-html-element-outside-design-system": noHtmlElementOutsideDesignSystem,
    "no-raw-design-value": noRawDesignValue,
    "sk-attribute-marker": skAttributeMarkerRule,
  },
};
