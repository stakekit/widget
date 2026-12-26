# Layouts are composition; Features are Layout-agnostic

Amends: 0013 (same decision; Layouts move to their own layer and Feature tiers become `model/` and `components/`).

The Widget presents one of two Layouts, the Compact Layout or the Dashboard
Layout, chosen by Host Configuration. Each Layout lives under
`layouts/<layout>/`: its shell, route table, tabs and page arrangement.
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

Presentation Settings carry visual differences such as call-to-action size,
gutter and tabs indicator. The root resolves them from the Layout's defaults
and the Host Profile's overrides and passes them to the Design System's theme
root on the element (ADR 0015). They are named after the difference, never
after the Layout, and no style is keyed by the Layout.

The route registry exports one route union per Layout; a route only one Layout
mounts belongs only to that union. A test checks each Layout's route table
against its union. Navigation started from a service states which Layouts its
target exists in.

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

A top-level `pages/` owner, Effect UI's own convention, was rejected for the
same reason a `layouts/` owner of every screen was before: it separates a
capability's screens from the Feature that owns its state and interface, and
both Layouts share nearly all of that state.

## Consequences

The public `layout: "compact" | "dashboard"` option is the host-facing switch;
the deprecated `dashboardVariant` is removed in this major. dependency-cruiser
forbids imports between `components/compact/` and `components/dashboard/` and
from Layout-free folders into either, and oxlint rejects Layout reads outside
`layouts/`, `app/` and Widget Configuration.
