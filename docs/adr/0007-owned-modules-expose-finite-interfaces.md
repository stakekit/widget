# Owned Modules expose finite interfaces

Amends: 0007 (same decision; Feature role files and the published-declaration rules change with the custom element).

An Owned Module is private by default and exposes only explicit, finite
interfaces required by real consumers. This adds interface-maintenance cost but
keeps dependency direction enforceable and lets implementations change without
creating accidental cross-Module contracts.

The folder layout is the interface: a Module's root files are its interface and
its subdirectories are private, so a Module keeps its root to the files its
consumers need. Modules are found by path (each child of a Module layer, or of
a declared Module Collection such as `features/borrow`), never registered one
by one, so a new Module is covered by the same rules the moment it exists.

A Feature's root files have fixed audiences: `index.ts` for pure model types
and the shared keys other Features read; `pages.ts` for the page and owner
components that only `layouts/` and `app/` mount; `views.ts` for components
other Features reuse. A Feature defines no services; an operation several
Features start is a service method.

The public-api layer may depend on a Domain Module only through that Module's
`contract.ts` interface, and Domain never depends on `public-api`. Domain
catalogues remain private unless their complete shape is intentionally a host
contract.

The root and `/define` declarations use the normal TypeScript declaration graph
and expose no external package: `effect` and every other dependency are bundled into the
element's build and stay out of the declarations, so hosts install nothing to
resolve types. A Domain contract that publishes a value derived from an Effect
schema exposes it from a types-only module. Packed consumers compile the root
entry under Bundler and NodeNext resolution, and an executable
declaration-graph check enforces that no external package is referenced.

The opt-in `/react` declaration alone may augment `react`. React 19 hosts
supply their own JSX types; the widget ships no wrapper or React runtime.
Packed consumers check both the opt-in and the absence of JSX augmentation
without it.

Dependency-cruiser derives every Module rule from the Module map
(`scripts/architecture/module-map.ts`) and restricts direct imports from
`public-api` to Domain `contract.ts` files.
