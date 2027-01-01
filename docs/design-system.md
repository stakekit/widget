# Design System contributor guide

The Design System is the Owned Module in `packages/widget/src/ui/` that holds
every visual decision of the Widget: tokens, themes, the scoped reset,
primitives, components, patterns, icons and artwork. Read this guide before
building or changing any UI. The decision and its rationale are in
[ADR 0015](adr/0015-the-design-system-owns-every-visual-decision.md); the
vocabulary (Design System, Appearance, Color Role, Appearance Preset,
Presentation Setting) is in [the glossary](../GLOSSARY.md).

This guide holds the choices the code cannot explain: which look to use when,
and why. Token values live in `src/ui/tokens/`, and each part's options in its
own doc comments. Paths below are relative to `packages/widget/`.

## Interfaces

- `src/ui/index.ts` is the main interface, for Features, Layouts and the root:
  parts as view functions that take Effect UI's element helper `h` and plain
  options, and their finite option types. It is the list of available parts; a
  part used only inside the Design System stays unexported until a caller
  needs it.
- `src/ui/composition.ts` is for the root (`src/app/`) only: the theme root and
  theme resolution, the operating system's display preferences, the overlay
  stack, and the key under which the wallet services share an open SDK modal.
  Layouts are not the root and cannot import it.

Nothing else under `src/ui/` is importable from outside it. The Design System
imports only its own modules and libraries. Its parts take plain values:
formatted strings, URLs, callbacks and finite choices. A Feature formats its
domain values, translates its copy and maps both onto Design System options.

## Composing in Features, Layouts and the root

Only the Design System draws elements (`h.*`), applies classes and styles, and
uses StyleX, Effect UI's kit (`effect/ui/kit`) and SVG markup. Everything else:

- composes parts, and passes colors, sizes, spacing and other looks only
  through options that accept tokens;
- keeps a component shaped by one Feature, such as its details pane or metric
  card, in that Feature, composed from Design System parts;
- lets the container decide the layout: a `Grid`'s `columns` can vary with
  `{ base, sm, md, split }`; every other layout option takes a single value.

A leading icon never indents a block of text. On a note, callout or status line
it sits inline at the start of the first line, so wrapped lines, bodies and
actions start at the text's own left edge: `Text`'s `icon`, an untitled
`Notice`, or an `InlineIcon` for a spinner. Only a list of facts that each carry
their own icon keeps the icons in a column, as bullets.

Tests locate elements by role and accessible name, or by the `testId` a part
takes, rendered as `data-testid`. Neither is a host contract: hosts style only
`::part(frame)` and theme through `appearance` (ADR 0016).

## One look per concept

### Rows and pickers

- **Card or flat.** Lists of what the user owns or did (positions, activity)
  use `card` rows, each a filled surface. Pickers use `flat` rows, which have
  no surface until hovered. Condensed rows are always flat.
- **Selection** reads the same in both: the selection ring inside the edge over
  the accent tint, never a trailing check, so hover and selection never look
  alike. A choice of several shows a check box per row instead. A `Select`'s
  compact menu is not a row list and keeps its item check.
- **Values that do not count.** A value that did not happen (a failed transfer)
  or no longer holds (a cap a later step replaced) is muted and struck through
  (`valueStruck`).
- **Named entities.** A label-value row whose value names a network, token,
  provider, yield or one validator leads the value with its logo (`DetailRow`'s
  `logo`). A list of several names, and an amount that only carries a symbol,
  stay text. Leave a network's logo out where the host hides network logos.
- **Picker triggers.** A picker of one choice opens from a `PickerTrigger`: the
  choice with its logo or, where a card already shows the choice, a label-only
  "Change" pill. Never use a borderless text button.
- **Search.** A `SelectSheet` with a search field holds its height, so the field
  never moves as matches change, and an empty or failed search shows its state
  where the options were. Its placeholder says what it searches ("Search
  tokens"). With a coarse pointer the field does not take focus on open, so no
  on-screen keyboard covers the options.
- **Sorting** goes at the end of the search field's row (`search.action`), as a
  `Select` with an `iconTrigger`, never as a second field under the search. Name
  the current sort in `search.order`.
- **Scroll position.** A `SelectSheet` opens on the current choice, and a new
  query or order shows its results from the top. After that only the keys scroll
  the list: a pointer toggling a choice, or a page adding options, leaves the
  rows where they are. Enter chooses only an option in view that is marked: the
  one the keys reached or, in a sheet of one choice, the current one. After a new
  query or order it chooses nothing until the keys move.

### Overlays and links

- A `Modal` is a bottom sheet in a narrow viewport and a centered dialog in a
  wider one. Its sheet closes by the kit `Drawer`'s own dismiss thresholds.
- An open `Modal` steps aside while another surface shows over it: `suspended`
  for one the caller opens, and automatically for a wallet SDK's modal. It
  hides without closing, shows again after, and returns focus to its opener
  only when it finally closes.
- `Tooltip` and `InfoTip` flip or shift to stay inside the viewport, not inside
  the dialog or the Widget's frame. Touch never opens a `Tooltip`, so it only
  repeats what the element already says. An explanation the user needs goes in
  an `InfoTip`, which may hold a few paragraphs and a source link.
- A dialog's `description` is its message, in the default tone. Muted text in a
  dialog is for side notes only. Its actions name where they lead ("Read the
  FAQ"), and an `ExternalLink` names its destination ("OFAC sanctions"), never
  a raw URL.

### Action cards and amounts

- One `ActionCard` holds the pending actions a position offers on one balance,
  such as rewards to claim or restake, or a withdrawal that is ready. Its label
  names the balance and each button names a verb, so no title repeats its
  button. While the position is out of date, one disabled "Waiting for your
  balance" replaces them. The same action offered several times on one balance is a row each,
  and one that takes an amount opens it in the card.
- The position's main amount actions, such as Unstake, Withdraw or a borrow
  position's Repay, are tabs, each with its own form and primary button, not
  `ActionCard`s.
- The card the screen leads with tints in `accent` and its leading button
  fills. An action the position needs because something is wrong, such as moving
  off a jailed validator, tints in `warning` and says why. A figure paid out to
  the user reads in `success`.
- `AmountPanel` says what is wrong in one place, the start of the line under
  the amount: `error` or, before an amount is typed, `warning` for a balance
  that cannot fund any. Reserve that line even before validation. The limits
  stay at its end, stated at full precision.
- Max fills the exact maximum the Feature allows, and that exact amount is
  validated and submitted. Display rounding never changes it.
- `notes` under the panel never come and go as the amount changes. Hold a
  note's line whenever it can apply, pass a null `text` while it loads, and
  show "—" when there is nothing to estimate.

### Loading and data

- Give controls that become usable together one `LoadingRegion`. It reserves
  their space at once, delays its placeholder and reveals the group once. Key it
  by what the user is waiting for, not by request or loading state.
- Keep usable results on screen during a refresh of the same selection. The
  Widget's initial mount uses `StandIn`.
- Buttons disable immediately; only their spinner waits. Feedback for
  transaction steps is never delayed.
- While a page loads what its call-to-action needs, a `cta` `Skeleton` stands
  in for it, so no accent fill shows before the action is known.
- Omit a chart without history. When only the selected period is empty, keep
  the period picker and offer a longer range when one exists.
- `AnimatedNumber` counts only to a value that changes while it shows, so
  returning to a screen never replays a count.

### Pages and flows

- **One way back, set by the Layout.** In the Dashboard, every page nested under
  a tab leads with one `PageHeader`: its back button and the trail from the
  tab. The Compact Layout has none, as the shell header steps back. Which one
  applies comes from the Layout's composition, never from the Feature reading
  the Layout.
- **Pane navigation.** In a Dashboard split, only the pane changing page
  transitions (`PaneTransition`), also when stacked. The other pane stays
  interactive and keeps its scroll and open sections. A data refresh does not
  replay navigation. Keep the owner of a flow's session above the transition.
- **Steps.** A request the user declined in the wallet reads as muted, not as
  an error; only a real failure reads in `danger`.
- **Call to action.** Put a form's primary action in a `Stack` with
  `actionFooter`, which keeps it above the software keyboard while editing.

### Scrolling

- `ScrollArea` and `VirtualList` fade an edge that cuts content off, so a
  clipped pane reads as scrolling. Reuse `scrollPaneStyles` for a new pane.
- A pane that overflows keeps its scroll from chaining to the page. One that
  fits leaves the wheel and touch to the page. `scrollPaneStyles.pane` tells
  them apart by `data-has-overflow-y`, which a new pane must set while it
  overflows.
- The element stops the wheel and touch moves that scroll a pane, or are over
  an open popup, at the shadow root (`src/app/element/scroll-guard.ts`). A host
  dialog's scroll lock would otherwise cancel them. A pane needs no code for it.
- A pane keeps its scrollbar's gutter whether or not it overflows, so content
  that grows never shifts. An element that scrolls with the browser's scrollbar
  applies `scrollStyles.stableGutter` beside its `overflow`. A `Modal` whose
  content scrolls itself sets `contentScrolls` and leaves the gutter to it.

## Tokens

Tokens are StyleX variables. Their CSS custom properties are not a host
contract: hosts theme the Widget only through `appearance`.

### Three tiers

1. **Palette**: raw colors, private to the token and theme definitions.
2. **Color Roles**: the semantic roles every part reads. Hosts can set them per
   color scheme.
3. **Derived roles**: when a host sets `accent`, its hover, tint, text, focus
   ring and `onAccent` are derived from it, and each status color's `*Soft` tint
   from its base. A host may set any derived role explicitly. The derivation is
   in `src/ui/theme/appearance.ts`.

### Color Roles

| Role                      | Use                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `background`              | Widget canvas                                                                                                                  |
| `surface`                 | Filled cards, rows, inputs                                                                                                     |
| `surfaceHover`            | Hover on interactive surfaces                                                                                                  |
| `surfaceRaised`           | Menus, popovers, picker trigger                                                                                                |
| `border`                  | Dividers                                                                                                                       |
| `borderStrong`            | Outlined cards and inputs                                                                                                      |
| `text`                    | Primary text                                                                                                                   |
| `textMuted`               | Secondary text                                                                                                                 |
| `textSubtle`              | Disabled and decorative text only, never information the user needs                                                            |
| `accent` / `accentHover`  | Primary actions and their hover                                                                                                |
| `onAccent`                | Text on accent                                                                                                                 |
| `accentSoft`              | Chips, selection tint, accent cards and notices, marked text                                                                   |
| `accentText`              | Links, chip text                                                                                                               |
| `success` / `successSoft` | Positive rates, claimable amounts and an estimate of what an amount earns; a rate of zero or none is `textMuted`, shown as "—" |
| `warning` / `warningSoft` | Action required, a jailed or inactive validator, risk, KYC notice, a balance that cannot fund any amount before one is typed   |
| `danger` / `dangerSoft`   | Errors and failures; on an invalid amount, only the line that says why and the amount panel's edge                             |
| `info` / `infoSoft`       | Informational notices, pending requests and positions in progress                                                              |
| `focusRing`               | Focus indicator                                                                                                                |
| `scrim`                   | Overlay backdrop                                                                                                               |

Rules:

- `info` is a hue of its own, never the accent's, so an informational notice
  never reads as a selected control. A host accent leaves it as shipped.
- Status colors appear as text or icons on their soft tint or straight on a
  surface role, never as white text on a solid status fill.
- Text roles keep 4.5:1 on every surface role they sit on, and focus rings and
  non-text indicators 3:1. Fills, hovers and the edges of soft badges and
  controls keep their own minimum separation.
  `tests/ui/tokens/color-contrast.test.ts` enforces these in every color scheme
  and Appearance Preset; a new role pair joins it.
- Utila is exempt from these checks, except its card edges, by product decision:
  it keeps the palette it ships with, `info` in its accent's hue included.

### Type

Sizes are in px, so the host's root font size does not scale them. Each role
fixes size, line height, weight and tracking together.

| Role       | Use                                                          |
| ---------- | ------------------------------------------------------------ |
| `display`  | Amount input; steps down as it fills                         |
| `title`    | Dialog titles, yield name, a summary's lead metric (tabular) |
| `heading`  | Section headings                                             |
| `metric`   | Metric values                                                |
| `body`     | Default text                                                 |
| `label`    | Field labels, tabs, metric labels                            |
| `caption`  | Metadata, helper text                                        |
| `overline` | Group headers                                                |

Amounts, rates and balances use tabular figures. Heading roles require an
explicit `as`, so headings form a real outline. Fonts are system stacks; no
webfont is loaded. A host's `font.sans` wins over a preset's and sets figures
too.

### Choosing other tokens

- **Radius**: `pill` is for round marks (avatars, spinners, dots, switches).
  Pill-shaped controls (chips, pill tabs, triggers) take `pillControl`, which a
  preset with tight corners rounds as its controls.
- **Geometry read by script** is still a token, read in pixels with
  `Number.parseFloat`, so styles and script never hold two copies.
- **Focus and selection** may share a color, so they differ by shape: focus is
  a line outside the edge past a gap, selection a ring inside the edge over a
  tint. Where a scrolling or clipping container would cut the focus ring off,
  use `interactiveStyles.inset` for a selectable surface and
  `focusRingStyles.inset` for a part never marked by a selection ring.
- **Hover and elevation**: hover is `surfaceHover` alone and selection never a
  shadow.
- **Disabled**: a control keeps its variant and state at the `disabled`
  opacity, so a disabled switch still reads as on or off. A primary or soft
  button instead takes a neutral fill under a readable label, because the label
  often says why it is disabled. A busy button keeps its full look and its
  focus, so the keyboard user can act again once it is done.
- **Hit areas**: small controls apply `hitAreaStyles.coarse`, which grows the
  hit area under a coarse pointer without changing the drawn size.
- **Motion**: styles use the `motion` tokens, which stop under
  `prefers-reduced-motion`. Motion driven from script takes its timing from
  `src/ui/tokens/motion-timing.ts` and must read the preference itself and show
  the final state at once. Keyframes that several parts play live in
  `src/ui/tokens/keyframes.stylex.ts`.
- **Container sizes** are the only thresholds for in-Widget layout. The Widget
  root and each `SplitView` pane are size containers, so a part lays out by the
  pane it is in. Whether the Dashboard splits is measured by `WidgetFrame` and
  read through `splitMarker`, not queried: Safari's page zoom distorts container
  queries. A property with values at more than one size uses `containerBand`,
  whose queries do not overlap.
- **The viewport** decides only how an overlay is presented and whether the
  frame fills the screen.

## Theme, Host Profiles and Layouts

The theme root applies the theme to everything the Widget draws in its shadow
root, popups included. Host content in a slot stays the host's.

Precedence, lowest to highest:

- **Appearance**: the base color scheme, the Host Profile's Appearance Preset,
  then the host's `appearance`, key by key. A preset may fix the color scheme
  (Porto dark, Utila light); the requested scheme then does not apply, nor do
  the host's `appearance` colors for it.
- **Presentation Settings** (call-to-action size, gutter, tabs indicator,
  surface style): the Layout's, then the Host Profile's overrides.

Rules:

- Components never branch on the host variant or read which Layout is active. A
  difference arrives as a preset theme or as a Presentation Setting, named after
  the difference.
- Preset values live in `src/ui/theme/`. A StyleX theme replaces any other theme
  over the same variables on an element, so a dark preset palette is built over
  every dark role.
- Call-to-action size and gutter are values, carried as variables. Tabs
  indicator and surface style change which styles apply: a component reads them
  with `stylex.when.ancestor('[data-sk-tabs-indicator="pill"]', presentationMarker)`
  in its own style map, never as an option.
- A new `data-sk-*` attribute or value joins `skAttributes`
  (`src/ui/sk-attributes.ts`) first. StyleX conditions spell the selector as a
  literal; scripts and tests build it with `skSelector`.
- Under `elevated`, filled cards lift off the canvas and the parts inside them
  stay flat: one level of elevation. Under `outlined`, they keep their fill and
  gain an edge.

Forced colors (Windows high contrast) replace a part's fills and text and drop
its shadows. A state drawn with those alone, such as a chosen tab or a meter's
fill, sets `forcedColorAdjust: "none"` under `forcedColors.active` and draws
itself with `highlight` and `onHighlight`. A part whose edge was only its fill,
such as a switch, also draws a border. Add such a part to
`tests/ui/forced-colors.browser.test.ts`.

## Extending instead of working around

When the Design System lacks something a screen needs, extend it; do not work
around it in the Feature.

1. Prefer an existing part with a new variant, tone or size over a new part.
2. Name the part after what it is visually, never after a Feature, Host Profile
   or Layout, and without an `SK` prefix.
3. Build interactive behavior on the matching Effect UI kit part, except the
   ones that look nodes up on the document and so fail in the shadow root: Menu,
   Combobox with its input in the popup, and NumberField's wheel scrubbing.
   `Tabs` and `Modal` work around their parts' smaller gaps
   (`tests/ui/kit-shadow-root.browser.test.ts`).
4. Register a popup in the overlay stack, so Escape closes only the topmost one,
   and render it inside the Widget's shadow root.
5. Style only with StyleX and tokens. Values computed at runtime (a marker
   position, a virtualizer size) use StyleX dynamic styles.
6. Take no class or style option, and make `as` a finite union.
7. Add a token or Color Role when no existing one fits.
8. Export the part from `src/ui/index.ts` once a caller outside needs it.
9. Add its Cases.

`pnpm lint` and `pnpm check-hygiene` enforce the import boundaries, the styling
rules and the token rules; their messages say what to use instead. Do not
suppress a rule to ship a screen. A suppression is a deliberate exception that
names the rule and states its reason after `--`:
`// oxlint-disable-next-line design-system/no-raw-design-value -- <why no token fits>`.

## Announcing and focus

- A `Notice` that answers what the user did takes a `role`: `alert` for a
  failure, `status` for news that can wait. One that is there from the start
  takes none.
- A Transaction Flow has one status region, above its pages. A page returns
  what the region says as `status`, and Yield's Review, a component, reports it
  to its flow; a page adds no region of its own for it.
- `PageTransition` and `PaneTransition` hand focus to the new page's heading
  after a keyboard or screen reader activation, and when the page moves on
  while a keyboard user is in it; never after a pointer press.

## Icons and artwork

- A new icon joins `glyphs` in `src/ui/icons/glyphs.ts` under a `*Icon` name, on
  the shared grid and as open strokes; `Icon` sets the stroke width, so every
  icon draws the same line at every size. Check it against its neighbors in the
  Icon Cases, in the playground's `?gallery`.
- Chevrons disclose or lead somewhere; `XIcon` closes or failed; `CheckIcon` is
  done or chosen.
- Brand artwork lives in `src/ui/artwork/`, exempt from the color-literal rule.
  Its colors never leak into controls or Color Roles.
- Third-party logos are drawn only through the avatars. Tokens, networks and
  providers are round; wallets and validators take `shape="square"`. A loaded
  logo shows whole, on no fill or ring.
- Pass an avatar the whole name, never a pre-cut initial: it draws the initials
  and picks their colors from the name, so one provider always looks the same.

## Cases

A part's Cases sit beside it (`*.cases.ts`) and are registered by hand in
`src/ui/cases.ts`. Add one for each variant and state, and update them in the
same change as the part. Nothing fails when a part has none. `HostSlot` has none
because its content is the host's.

`tests/ui/cases.browser.test.ts` mounts every Case in each color scheme and
Appearance Preset and fails on an accessibility violation or an unexpected
console error. It has two gaps to cover with the part's own tests:

- Cases run only with the `filled` surface style and the `underline` tabs
  indicator, whatever the preset. Test `elevated`, `outlined`, `pill` and `tint`
  separately.
- A mounted Case is not operated. Test keyboard operation, the disabled state,
  open and close, focus return and selection in the part's browser tests, which
  run popups in WebKit too.
