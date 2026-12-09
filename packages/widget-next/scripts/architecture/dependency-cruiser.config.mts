/**
 * Import rules used by `check-architecture.ts`. Every path comes from the
 * Module map (`module-map.ts`): the layer matrix, the `#legacy/*` layers,
 * Module privacy, interface audiences, Feature tiers and the Design System's
 * rules.
 *
 * `#legacy/*` resolves to `../widget/src/*` (relative to this package). Those
 * files are not followed; an import of one counts as an import of its layer.
 */
import type { IConfiguration, IForbiddenRuleType } from "dependency-cruiser";

import {
  collectionChildPattern,
  entryPaths,
  featureTiers,
  interfaceRoles,
  layerImports,
  layerNames,
  legacyLayers,
  moduleCollections,
  moduleLayers,
  moduleRootPattern,
} from "./module-map.ts";

const legacySource = "\\.\\./widget/src/";

/** A layer's own files, or, for a `#legacy` layer, the old package's. */
const layerPath = (name: string) =>
  (legacyLayers as ReadonlyArray<string>).includes(name)
    ? `^(?:src|${legacySource})${name}/`
    : `^src/${name}/`;
const layerRoot = `^(?:src|${legacySource})(?:${layerNames.join("|")})/`;
const undeclaredLayerPath = `^src/(?!(?:${layerNames.join("|")})(?:/|$))[^/]+/`;

const moduleLayerGroup = `(?:${moduleLayers.join("|")})`;
const roleGroup = `(?:${interfaceRoles.join("|")})`;
/** A Module root directory: a Module layer's child or a collection's child. */
const anyModuleRoot = `(?:${collectionChildPattern}|${moduleRootPattern})`;
const rootFile = (name: string) => `^${anyModuleRoot}/${name}\\.ts$`;
const escape = (path: string) => path.replaceAll(".", "\\.");

const makeLayerRules = (): IForbiddenRuleType[] =>
  layerNames.map((name) => ({
    name: `layer-${name}`,
    severity: "error",
    comment: `${name} dependencies follow the default-deny layer matrix.`,
    from: { path: `^src/${name}/` },
    to: { path: layerRoot, pathNot: layerImports[name].map(layerPath) },
  }));

/** Subdirectories are private to their Module, at every Module level. */
const makeModulePrivacyRules = (): IForbiddenRuleType[] => {
  const comment =
    "A Module's root files are its interface; its subdirectories are private.";
  const privatePath = `^src/${moduleLayerGroup}/[^/]+/[^/]+/`;
  return [
    {
      name: "module-subdirectories-private",
      severity: "error",
      comment,
      from: { path: `^(src/${moduleLayerGroup}/[^/]+)/` },
      to: { path: privatePath, pathNot: "^$1/" },
    },
    {
      name: "module-subdirectories-private",
      severity: "error",
      comment,
      from: { pathNot: `^src/${moduleLayerGroup}/[^/]+/` },
      to: { path: privatePath },
    },
    ...moduleCollections.flatMap((collection): IForbiddenRuleType[] => [
      {
        name: "module-subdirectories-private",
        severity: "error",
        comment: `${comment} Each child of ${collection} is a Module.`,
        from: { path: `^(${collection}/[^/]+)/` },
        to: { path: `^${collection}/[^/]+/[^/]+/`, pathNot: "^$1/" },
      },
      {
        name: "module-subdirectories-private",
        severity: "error",
        comment: `${comment} Each child of ${collection} is a Module.`,
        from: { path: `^${collection}/[^/]+$` },
        to: { path: `^${collection}/[^/]+/[^/]+/` },
      },
    ]),
  ];
};

/** Rules for root files whose role fixes their audience or content. */
const makeInterfaceRoleRules = (): IForbiddenRuleType[] => [
  {
    name: "pages-importers",
    severity: "error",
    comment:
      "Only Layouts and application composition, or a Module Collection's own pages.ts, import a Feature's pages.ts.",
    from: { pathNot: ["^src/layouts/", "^src/app/"] },
    to: { path: "^src/features/[^/]+/pages\\.ts$" },
  },
  ...moduleCollections.map((collection): IForbiddenRuleType => ({
    name: "pages-importers",
    severity: "error",
    comment:
      "Only Layouts and application composition, or a Module Collection's own pages.ts, import a Feature's pages.ts.",
    from: {
      pathNot: ["^src/layouts/", "^src/app/", `^${collection}/pages\\.ts$`],
    },
    to: { path: `^${collection}/[^/]+/pages\\.ts$` },
  })),
  {
    name: "index-is-headless",
    severity: "error",
    comment:
      "A main interface holds model types and shared keys; components are exposed by pages.ts or views.ts.",
    from: { path: rootFile("index") },
    to: { path: `^${anyModuleRoot}/components/` },
  },
  {
    name: "no-self-interface-imports",
    severity: "error",
    comment:
      "A Module's own code imports its implementation, never its role interfaces.",
    from: { path: `^(${anyModuleRoot})/`, pathNot: rootFile(roleGroup) },
    to: { path: `^$1/${roleGroup}\\.ts$` },
  },
  {
    name: "no-cross-module-reexports",
    severity: "error",
    comment:
      "A Module interface re-exports only its own code, or, for a Module Collection, its children's interfaces.",
    from: { path: `^(${anyModuleRoot})/[^/]+\\.ts$` },
    to: {
      path: `^src/${moduleLayerGroup}/`,
      pathNot: "^$1/",
      dependencyTypes: ["export"],
    },
  },
];

/** Within a Feature, tiers depend only downward. */
const makeTierRules = (): IForbiddenRuleType[] =>
  featureTiers.slice(1).map((tier, index) => ({
    name: `tier-${tier}-imports-down`,
    severity: "error",
    comment: `Tiers depend downward (${featureTiers.join(" → ")}); ${tier}/ never imports ${featureTiers
      .slice(0, index + 1)
      .join("/ or ")}/.`,
    from: { path: `^(${anyModuleRoot})/${tier}/` },
    to: {
      path: `^$1/(?:${featureTiers.slice(0, index + 1).join("|")})/`,
    },
  }));

const packagePath = (names: ReadonlyArray<string>) =>
  `(?:^|/node_modules/)(?:${names.join("|")})(?:/|$)`;

/** StyleX, which only the Design System imports. */
const stylexPath = packagePath(["@stylexjs/[^/]+"]);
/** `effect/ui/kit`, which only the Design System imports. */
const kitPath = "(?:^|/node_modules/)effect/(?:dist/)?ui/kit(?:/|$)";
const styleModulePath = "\\.stylex\\.ts$|\\.css$";

const architectureConfiguration: IConfiguration = {
  forbidden: [
    {
      name: "undeclared-layer-imports",
      severity: "error",
      from: {},
      to: { path: undeclaredLayerPath },
    },
    {
      name: "undeclared-layer-dependencies",
      severity: "error",
      from: { path: undeclaredLayerPath },
      to: {},
    },
    {
      name: "legacy-layers-only",
      severity: "error",
      comment: `#legacy/* reads only the old package's ${legacyLayers.join(", ")} layers; its features, ui and app are never imported.`,
      from: {},
      to: {
        path: "^\\.\\./widget/",
        pathNot: `^${legacySource}(?:${legacyLayers.join("|")})/`,
      },
    },
    ...makeLayerRules(),
    ...makeModulePrivacyRules(),
    ...makeInterfaceRoleRules(),
    ...makeTierRules(),
    {
      name: "package-entries-outbound-only",
      severity: "error",
      comment:
        "Package entries are outbound-only; import from the defining module.",
      from: {},
      to: { path: `^(?:${entryPaths.map(escape).join("|")})$` },
    },
    {
      name: "generated-runtime-clients-private",
      severity: "error",
      comment: "Generated API clients stay private to services/api.",
      from: { pathNot: "^src/services/api/" },
      to: {
        path: `^(?:src|${legacySource})generated/api/(?:borrow-client|legacy|yield)\\.ts$`,
      },
    },
    {
      name: "public-api-domain-contracts-only",
      severity: "error",
      comment:
        "Host declarations may import Domain only through explicit contract.ts files.",
      from: { path: "^src/public-api/" },
      to: {
        path: `^(?:src|${legacySource})domain/`,
        pathNot: `^(?:src|${legacySource})domain/.+/contract\\.ts$`,
      },
    },
    {
      name: "design-system-owns-styling-libraries",
      severity: "error",
      comment:
        "Only the Design System imports StyleX and effect/ui/kit. Compose a Design System part, or extend the Design System when none fits.",
      from: { pathNot: "^src/ui/" },
      to: { path: [stylexPath, kitPath] },
    },
    {
      name: "design-system-owns-style-modules",
      severity: "error",
      comment:
        "Only the Design System defines and imports style modules (`*.stylex.ts`, `.css`).",
      from: { pathNot: "^src/ui/" },
      to: { path: styleModulePath },
    },
    {
      name: "design-system-internals-private",
      severity: "error",
      comment:
        "Features and Layouts use the Design System through its main interface (`ui/index.ts`); the root also through its composition interface (`ui/composition.ts`).",
      from: { pathNot: "^src/ui/" },
      to: {
        path: "^src/ui/",
        pathNot: "^src/ui/(?:index|composition)\\.ts$",
      },
    },
    {
      name: "design-system-composition-importers",
      severity: "error",
      comment:
        "Only the root (application composition) imports the Design System's composition interface.",
      from: { pathNot: ["^src/app/", "^src/ui/"] },
      to: { path: "^src/ui/composition\\.ts$" },
    },
    {
      name: "compact-layout-components-independent",
      severity: "error",
      comment:
        "A Feature's Compact Layout components never import its Dashboard Layout components; what both Layouts render lives in `components/`.",
      from: { path: "^src/features/.+/components/compact/" },
      to: { path: "^src/features/.+/components/dashboard/" },
    },
    {
      name: "dashboard-layout-components-independent",
      severity: "error",
      comment:
        "A Feature's Dashboard Layout components never import its Compact Layout components; what both Layouts render lives in `components/`.",
      from: { path: "^src/features/.+/components/dashboard/" },
      to: { path: "^src/features/.+/components/compact/" },
    },
    {
      name: "layout-components-are-leaves",
      severity: "error",
      comment:
        "Layout-specific components are exposed by the Feature's pages.ts to Layouts; logic, shared components and lower owners never depend on them.",
      from: {
        path: [
          "^src/(?:domain|queries|services|shared)/",
          "^src/features/.+/model/",
          "^src/features/.+/components/(?!compact/|dashboard/)",
        ],
      },
      to: { path: "^src/features/.+/components/(?:compact|dashboard)/" },
    },
    {
      name: "no-circular-dependencies",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-unresolved-imports",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    combinedDependencies: true,
    doNotFollow: { path: ["node_modules", "^\\.\\./widget/"] },
    includeOnly: ["^src/", "^\\.\\./widget/", stylexPath, kitPath],
    moduleSystems: ["es6"],
    progress: { type: "none" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      conditionNames: ["import", "default"],
      exportsFields: ["exports"],
    },
  },
};

export default architectureConfiguration;
