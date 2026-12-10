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

## Considered options

- **Effect UI's `defineElement`.** Rejected: it cannot add methods,
  document-level CSS, error events or a double-load guard.
- **A closed shadow root.** Rejected: test locators and host debugging tools
  cannot reach a closed root, and closing it protects nothing a host could not
  already do to the page.
- **Shipping framework wrappers (React first).** Rejected for now: every
  current host can use the element directly, and each wrapper is a second
  public interface to version and test.
- **No shadow root, scoped CSS only.** Rejected: host CSS keeps reaching the
  Widget's elements, so the scoped reset must out-rank every host stylesheet.

## Consequences

Callbacks such as `tracking` and `onMountAnimationComplete`, `children`,
`HelpModal`, `chainModal`, `portalContainer`, `SKApp` and `renderSKWidget` are
removed in the same major. Server-rendered hosts emit an empty element that
renders once defined in the browser. The public types add
`YieldWidgetElement`, `YieldWidgetEventMap` and an `HTMLElementTagNameMap`
entry, and `check:host-bundlers` covers `/define` and the CDN module.
