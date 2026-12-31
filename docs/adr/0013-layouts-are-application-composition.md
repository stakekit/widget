# Layouts are composition; Features are Layout-agnostic

The Widget presents one of two Layouts, the Compact Layout or the Dashboard
Layout, chosen by the host's `layout` option. Each Layout lives under
`layouts/<layout>/`: its shell, page table, tabs and page arrangement.
Features own their screens and state for both Layouts and never read which
Layout is active, so a Feature's behavior cannot silently diverge between
Layouts and a Layout can change without touching Feature logic.

Inside a Feature, `components/` holds what both Layouts render, while
`components/compact/` and `components/dashboard/` hold Layout-specific screens
and never import each other; only the Feature's `pages.ts` exposes them.
`model/` is Layout-free and named after what it models. A Layout difference is
expressed as a Layout-specific component, a prop supplied by the Layout that
names the difference rather than the Layout, or a Presentation Setting; it is
never a runtime branch on the Layout inside a Feature.

The root resolves Presentation Settings from the Layout's defaults and the Host
Profile's overrides and passes them to the Design System's theme root
(ADR 0015). They are named after the difference, never after the Layout, and no
style is keyed by the Layout.

## Routes

One registry defines every route, and each Layout has a route union built from
it: both share the Yield routes, and only the Dashboard Layout's has the Borrow
routes. A route a Layout doesn't mount is therefore not a value it can navigate
to.

The Widget Instance owns the in-memory history, above both Layouts; each
mounted Layout has a Router over it. So the page and the way back from it
survive a live `layout` change and a maintenance spell, which unmount the
Layout. A page's own state does not: a Transaction Flow's Steps leave for
where the flow started. What a Review's Direct Transactions already sent is
kept with its history entry (ADR 0011). A Widget with Borrow never changes to
the Compact Layout, which has no Borrow routes: that update is rejected.

The Layouts share what a route represents, including which Transaction Flow
it belongs to. Neither Layout derives that identity from the other's page
table. Each decides which routes share a mounted page and which wallet
guards share a Wallet Scope Owner. A path is not a page key: a Dashboard
Layout change of Yield Category can mount a new page at the same path,
while Review, Steps and Complete need one Transaction Flow across paths
(ADR 0011).

Both Layouts apply the same transition rules. The wallet guard can redirect
before a route is accepted. An outgoing page keeps its last route until its
exit finishes. Return scroll belongs to the destination and Wallet Scope
Owner, so it can survive a page remount but not a change of owner.

## Considered options

- **A top-level `pages/` owner**, Effect UI's own convention, **or a
  `layouts/` owner of every screen.** Rejected: either separates a capability's
  screens from the Feature that owns its state and interface, and both Layouts
  share nearly all of that state.
