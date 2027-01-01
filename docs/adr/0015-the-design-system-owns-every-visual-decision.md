# The Design System owns every visual decision

Amends: 0015 (same decision; Effect UI's headless kit replaces Base UI, the shadow root replaces the portal container, and Motion, Recharts and TanStack Virtual are removed).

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
last argument wins, whatever file declared the style. It keeps a class-name
prefix unique to the Widget and no CSS layers.

The Widget renders in an open shadow root, so host CSS does not reach it and
its CSS does not reach the host. The build splits StyleX's output in two: a
shadow-root stylesheet, adopted by the element, whose token defaults sit on
`:host` and whose reset is scoped to the shadow tree; and a page-level part,
registered once per page, holding what browsers only honor at document level
(`@property` registrations, any `@font-face`). The theme root is a wrapper
inside the shadow root carrying the theme classes, Presentation Settings and
Appearance variables. Hosts style the Widget's frame through `::part(frame)`
only; the Design System's custom properties are not a host contract.

## Behavior: the Effect UI kit

`effect/ui/kit` provides every interactive behavior (dialogs, drawers,
selects, tabs, popovers, tooltips and the other controls), bundled with the
Widget. Popups open in the browser's top layer from inside the shadow tree, so
they inherit the theme and need no portal. Kit parts that look nodes up on the
document instead of their own root (Menu, Combobox with its input in the
popup, NumberField's wheel scrubbing) are not used; the Tabs indicator is
measured by the Design System. The modal is one Drawer, shown as a centered
dialog above 520px, where no swipe closes it, and as a sheet below, with the
Drawer's own dismiss thresholds: two parts would rebuild an open modal's content
as the viewport crosses that width. Every popup registers in an
overlay stack owned by the theme root: the element stops Escape at its
boundary and closes only the top popup, so a host dialog around the Widget
never closes first. While a wallet SDK's own modal is open, every Widget
modal closes, because the SDK renders in the page body beneath the top layer.

Animation uses CSS keyframes and transitions from motion tokens, the Web
Animations API for measured heights, and frame-driven tweens for figures;
exits wait for their animations before the leaving element goes. View
Transitions are not used. Reduced motion turns animation off.

## Appearance

Hosts theme the Widget through `appearance`: Color Roles for light and dark, a
color scheme of `light`, `dark` or `system`, and radius, control-height, font
and weight settings. Changes apply live (ADR 0004). Invalid values are dropped
with a `yield-config-warning`; the rest of the Host Configuration still
applies. Precedence, lowest to highest: the base scheme, the Host Profile's
Appearance Preset, then `appearance`, which wins key by key.

## Considered options

- **Keeping Base UI.** Not possible without React.
- **Storybook's web-components renderer.** Rejected: component states would be
  defined twice, as stories and as Effect UI Cases.
- **A global `document` shim for kit lookups.** Rejected: it changes what the
  host page sees as `document.activeElement` while focus is inside the Widget.
- **View Transitions for page transitions.** Rejected: outside the browser
  floor, and blind to names inside a shadow root.

## Consequences

dependency-cruiser allows StyleX and `effect/ui/kit` only inside the Design
System and restricts Features and Layouts to its main interface. oxlint rejects
raw `h.*` elements, classes, styles and `sx` outside the Design System, raw
design values inside it outside its tokens and artwork, and imports of the
unsupported kit parts. Every part names each variant and state as an Effect UI
`Case`; one browser test mounts every Case in every color scheme and Appearance
Preset and fails on accessibility violations or console errors, and a gallery
page shows them for review. A contrast test checks every text/surface Color
Role pair in every scheme and Appearance Preset but Utila.
