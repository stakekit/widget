/**
 * The Module map of `widget-next` (spec §3; ADR drafts 0007, 0013): the
 * layers under `src`, what each may import, and where Modules start. Every
 * architecture check derives its paths from here: the dependency-cruiser
 * rules, the Module cycle check, and the oxlint rules that apply to Module
 * interfaces.
 *
 * A Module is an immediate child of a Module layer (a directory or a single
 * file), a child of a Module Collection, or a whole other layer. Its root
 * files are its interface; its subdirectories are private.
 */

export const layerNames = [
  "public-api",
  "app",
  "layouts",
  "features",
  "ui",
  "queries",
  "services",
  "domain",
  "generated",
  "shared",
] as const;

export type LayerName = (typeof layerNames)[number];

/**
 * What each layer may import: a default-deny matrix of the direction
 * `public-api ← app ← layouts ← features ← (ui, queries) ← services ← domain
 * ← generated`, with `shared` below every layer above `domain`. The Design
 * System imports only itself (ADR draft 0015); `public-api` reads Domain only
 * through `contract.ts` files (`public-api-domain-contracts-only`).
 */
export const layerImports: Readonly<
  Record<LayerName, ReadonlyArray<LayerName>>
> = {
  "public-api": ["public-api", "app", "domain"],
  app: [
    "app",
    "layouts",
    "features",
    "ui",
    "queries",
    "services",
    "domain",
    "shared",
  ],
  layouts: [
    "layouts",
    "features",
    "ui",
    "queries",
    "services",
    "domain",
    "shared",
  ],
  features: ["features", "ui", "queries", "services", "domain", "shared"],
  ui: ["ui"],
  queries: ["queries", "services", "domain", "shared"],
  services: ["services", "domain", "generated", "shared"],
  domain: ["domain", "generated"],
  generated: ["generated"],
  shared: ["shared", "domain"],
};

/**
 * Old-package layers `#legacy/*` may read (`packages/widget/src/<layer>`),
 * each counting as the layer of the same name. Its `features`, `ui` and `app`
 * never.
 */
export const legacyLayers = [
  "domain",
  "services",
  "generated",
  "shared",
] as const satisfies ReadonlyArray<LayerName>;

/**
 * Layers whose immediate children are Modules; every other layer is one
 * Module. Application composition (`app`), the Layouts and the Design System
 * are one Module each.
 */
export const moduleLayers = [
  "features",
  "queries",
  "services",
  "domain",
  "shared",
] as const satisfies ReadonlyArray<LayerName>;

/** Modules whose subdirectories are child Modules rather than private code. */
export const moduleCollections = ["src/features/borrow"] as const;

/**
 * Root files with a fixed audience (ADR draft 0007): `index` for model types
 * and shared keys, `pages` for the page and owner components only `layouts/`
 * and `app/` mount, `views` for components other Features reuse. Any other
 * root file of a Module is part of its main interface.
 */
export const interfaceRoles = ["index", "pages", "views"] as const;

/** Feature tiers, from the most to the least dependent. */
export const featureTiers = ["components", "model"] as const;

/** The package entries; nothing under `src` imports them. */
export const entryPaths = ["src/index.ts", "src/define.ts"] as const;

/** A regular expression source matching a Module root directory, unanchored. */
export const moduleRootPattern = `src/(?:${moduleLayers.join("|")})/[^/]+`;

/** A regular expression source matching a collection child Module root. */
export const collectionChildPattern = `(?:${moduleCollections.join("|")})/[^/]+`;

/** The Module that owns `path`, a `src`-relative POSIX path. */
export const resolveModule = (path: string): string | null => {
  const segments = path.split("/");
  if (segments[0] !== "src" || segments.length < 2) return null;
  if (segments.length === 2) return path;

  const layer = segments[1] ?? "";
  if (!(moduleLayers as ReadonlyArray<string>).includes(layer)) {
    return `src/${layer}`;
  }

  const owner = segments.slice(0, 3).join("/");
  const isCollection = (moduleCollections as ReadonlyArray<string>).includes(
    owner
  );
  return isCollection && segments.length > 4
    ? segments.slice(0, 4).join("/")
    : owner;
};

/** Globs matching every Module interface file, for file-scoped lint rules. */
export const moduleInterfaceGlobs: ReadonlyArray<string> = [
  ...moduleLayers.flatMap((layer) => [
    `src/${layer}/*.ts`,
    `src/${layer}/*/*.ts`,
  ]),
  ...moduleCollections.map((collection) => `${collection}/*/*.ts`),
  "src/ui/index.ts",
  "src/ui/composition.ts",
];
