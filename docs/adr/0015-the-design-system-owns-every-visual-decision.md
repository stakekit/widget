# The Design System owns every visual decision

The Widget's visual decisions belong to one Owned Module, the Design System
(`src/ui/`): tokens, themes, the scoped reset, primitives, components, patterns,
icons and artwork. Only the Design System uses StyleX, `effect/ui/kit`, raw
`h.*` element builders and SVG markup. Features and Layouts build UI only by
composing the Design System's parts: they write no elements, classes, styles or
raw values. A screen that looks wrong is fixed by changing or extending the
Design System, so every screen keeps one look and every fix reaches every
screen.

The Design System publishes two interfaces under ADR 0007: `index.ts` for
Features and Layouts (parts and their finite option types) and
`composition.ts` for the root (the theme root, theme resolution and the
Presentation Settings it applies). It imports only its own modules and
libraries and receives plain values: Features format their domain values,
translate their copy and map both onto Design System options.

A part is a view function, controlled by its caller: open state and values live
in the calling component's Model, and the part reports what the user did as the
caller's messages. A part is a component only when it owns presentation state
no caller should hold, such as typed text and its caret, a running tween, a
leaving page or a modal's opener.

## Styling: StyleX in the shadow root

The Widget styles with StyleX because `stylex.props` merges per property and the
last argument wins, whatever file declared the style.

The Widget renders in an open shadow root, so host CSS does not reach it and
its CSS does not reach the host. Only what browsers honor at document level,
such as `@property` registrations, is registered on the page. Hosts style the
Widget's frame through `::part(frame)` only; the Design System's custom
properties are not a host contract.

## Behavior: the Effect UI kit

`effect/ui/kit` provides the interactive behavior of dialogs, selects, tabs,
popovers and the other controls. Kit parts that look nodes up on the document
instead of their own root are not used, since the document cannot see into the
shadow root.

Popups open in the browser's top layer from inside the shadow tree, so they
inherit the theme and need no portal. Two consequences follow:

- The element stops Escape at its boundary, cancels the browser's own action
  and closes only the top popup, so a host dialog around the Widget, a native
  one included, never closes first.
- A wallet SDK's own modal renders in the page body, beneath the top layer.
  While one is open, every open Widget modal steps aside: it is hidden but
  stays open, keeps its opener and shows again afterwards.

## Appearance

Hosts theme the Widget through `appearance`, a semantic description rather than
access to tokens, so the Design System can change its internals without
breaking a host. Changes apply live (ADR 0004). Precedence, lowest to highest:
the base scheme, the Host Profile's Appearance Preset, then `appearance`, which
wins key by key; a preset may still fix the color scheme. An invalid value is
dropped with a `yield-config-warning`, and the rest of the Host Configuration
applies.

## Considered options

- **Storybook's web-components renderer.** Rejected: component states would be
  defined twice, as stories and as Effect UI Cases.
- **A global `document` shim for kit lookups.** Rejected: it changes what the
  host page sees as `document.activeElement` while focus is inside the Widget.
- **View Transitions for page transitions.** Rejected: outside the browser
  floor, and blind to names inside a shadow root.

## Consequences

dependency-cruiser and oxlint enforce the boundary, so a Feature that needs a
new look must extend the Design System first. Every part names each variant and
state as an Effect UI `Case`, which the accessibility test and the review
gallery both read. How to use and extend the parts is in
[the design system guide](../design-system.md).
