# The Widget is a `<yield-widget>` custom element

Hosts embed the Widget as `<yield-widget>`, a custom element the Widget
defines itself (`YieldWidgetElement`) over Effect UI's `BrowserHost`, rendering
into an open shadow root. The Widget no longer depends on
or exports a UI framework, so React, Angular, Vue and plain HTML hosts embed it
the same way and the Widget's React version can no longer conflict with the
host's.

The element is the whole host contract:

- **Configuration** arrives as one property per Host Configuration field and a
  kebab-case attribute for each top-level scalar. Writes within one task are
  checked as one Widget Configuration (ADR 0004 read tiers apply).
- **Notifications** are DOM events prefixed `yield-`; request-and-reply stays as
  function properties (external provider wallets, `mapWalletFn`, icon mapping
  functions).
- **Imperative requests** are methods: `switchChain`, `openHelp`.
- **Host content** goes into named slots: `chain-picker`, `footer`.
- **Host styling** reaches only `::part(frame)`; everything else is
  `appearance` (ADR 0015).

The shadow root is open so tests and host tooling can reach inside it; its
contents are still not a contract. The package root has no side effects;
`@stakekit/widget/define` and the CDN module define the element.

Framework wrappers sit on top of the element, one package each:
`@stakekit/widget-react`, `@stakekit/widget-vue`, `@stakekit/widget-svelte` and
`@stakekit/widget-angular`. Each renders `<yield-widget>`, declares its inputs
and outputs from the root's `yieldWidgetProperties` and `yieldWidgetEvents`
(so a new field or event reaches every wrapper or fails its drift test),
passes event `detail` to camelCase callbacks (`yield-chain-state` is
`chainState`), maps the slots to the framework's own idiom and exposes the
element's methods. The element stays the contract; a wrapper adds no behavior,
and `@stakekit/widget` itself depends on no UI framework.

## Considered options

- **Effect UI's `defineElement`.** Rejected: it cannot add methods,
  document-level CSS, error events or a double-load guard.
- **A closed shadow root.** Rejected: test locators and host debugging tools
  cannot reach a closed root, and closing it protects nothing a host could not
  already do to the page.
- **No framework wrappers, the element alone.** Rejected before 1.0 (it was the
  first choice): every host could use the element, but React needed a copied
  JSX type file and ref wiring, Vue a compiler option, and Angular
  `CUSTOM_ELEMENTS_SCHEMA`, which turns off template type-checking for it.
- **Wrappers as subpaths of `@stakekit/widget`.** Rejected: Angular libraries
  need the Angular compiler's partial compilation and Svelte components ship
  uncompiled, so they need their own builds, and optional peer dependencies on
  four frameworks in one package confuse installs.
- **No shadow root, scoped CSS only.** Rejected: host CSS keeps reaching the
  Widget's elements, so the scoped reset must out-rank every host stylesheet.

## Consequences

Callbacks such as `tracking` and `onMountAnimationComplete`, `children`,
`HelpModal`, `chainModal`, `portalContainer`, `SKApp` and `renderSKWidget` are
removed in the same major. Server-rendered hosts emit an empty element that
renders once defined in the browser. The public types add
`YieldWidgetElement`, `YieldWidgetEventMap` and an `HTMLElementTagNameMap`
entry, and `check:host-bundlers` covers `/define` and the CDN module.
The wrappers are versioned and released with `@stakekit/widget`, and each is
covered by its own tests and an example host in the smoke run.
