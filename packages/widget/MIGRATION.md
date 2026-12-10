# Migrating to `@stakekit/widget` 1.0

Version 1.0 replaces the React component `SKApp` and the bundled renderer
`renderSKWidget` with one custom element, `<yield-widget>`. React, Angular,
Vue and plain pages all use the same element: you set the configuration as
properties or attributes, listen to `yield-*` DOM events, call two methods,
and fill two slots. The widget renders into the element's own (open) shadow
root, so it ships no stylesheet to import and page CSS no longer reaches its
insides.

Most configuration fields keep their names and value types. What changes is
how you mount the widget, how it reports to you, and how you style it.

## Contents

- [Install and load](#install-and-load)
- [What was removed or changed](#what-was-removed-or-changed)
- [Configuration](#configuration)
- [Events](#events)
- [Methods](#methods)
- [Slots and styling](#slots-and-styling)
- [From `theme` to `appearance`](#from-theme-to-appearance)
- [Renamed translation keys](#renamed-translation-keys)
- [Tracking](#tracking)
- [Wallet adapter results](#wallet-adapter-results)
- [Hosts](#hosts): [React](#react), [Next.js](#nextjs),
  [Angular](#angular), [Vue](#vue), [Svelte](#svelte),
  [plain HTML](#plain-html), [CDN](#cdn)
- [One widget per page](#one-widget-per-page)
- [Server rendering](#server-rendering)
- [Supported browsers](#supported-browsers)
- [Known limitation: wallet connection inside a host's modal dialog](#known-limitation-wallet-connection-inside-a-hosts-modal-dialog)
- [Skipping the terms dialog (`tosAccepted`)](#skipping-the-terms-dialog-tosaccepted)
- [Changes your users will notice](#changes-your-users-will-notice)

## Install and load

```sh
pnpm add @stakekit/widget@^1
```

| Entry                                               | What it does                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@stakekit/widget`                                  | No side effects. Types, the constants `EvmChainIds`, `MiscChainIds`, `SubstrateChainIds`, `YieldCategory` and `YieldProviderId`, `yieldWidgetProperties` and `yieldWidgetEvents` (what the framework wrappers are built from), and `defineYieldWidget()`, which defines the element and returns its class. |
| `@stakekit/widget/define`                           | Defines `<yield-widget>` when imported. Its types register the element in `HTMLElementTagNameMap`, so `document.querySelector("yield-widget")` is typed.                                                                                                                                                   |
| `dist/yield-widget.js` (a file in the package)      | The same as `/define`, as a file for a `<script type="module">` from a CDN. Its chunks load from beside it.                                                                                                                                                                                                |
| `@stakekit/widget/jsx`, `/jsx/preact`, `/jsx/solid` | Types only: put `<yield-widget>` in React 19's, Preact's or Solid's JSX `IntrinsicElements`, with the configuration as props and the events as `on<event-name>` (Solid: `on:<event-name>`) props. Import one for its types: `import type {} from "@stakekit/widget/jsx"`.                                  |

The package has no required framework peer dependency (the frameworks the
`/jsx` entries type are optional peers). Typed components for React,
Vue, Svelte and Angular ship as separate packages: `@stakekit/widget-react`,
`@stakekit/widget-vue`, `@stakekit/widget-svelte` and
`@stakekit/widget-angular`.

Import `/define` (or call `defineYieldWidget()`) before your framework renders
`<yield-widget>`. Once the element is defined, frameworks set your values as
properties instead of attributes. A second copy of the widget on the page
(for example the npm build and the CDN file) keeps the first definition and
logs a warning when the versions differ.

## What was removed or changed

| 0.0.x                                                                               | 1.0                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<SKApp {...props} />`                                                              | `<yield-widget>`, with each prop as an element property of the same name. See [Hosts](#hosts).                                                                                                                                     |
| `renderSKWidget({ container, ...props })`                                           | Create a `yield-widget` element, set its properties and append it where `container` was.                                                                                                                                           |
| `rerender(props)`                                                                   | Set the changed properties on the element. Writes made in the same task are checked together.                                                                                                                                      |
| `unmount()`                                                                         | Remove the element. Inserting it again starts a fresh widget; moving it within the same task keeps its state.                                                                                                                      |
| `@stakekit/widget/bundle`                                                           | `@stakekit/widget/define`, or `dist/yield-widget.js` from a CDN.                                                                                                                                                                   |
| `import "@stakekit/widget/style.css"`                                               | Delete it. Styles load with the element.                                                                                                                                                                                           |
| `SKAppProps`, `BundledSKWidgetProps`                                                | `YieldWidgetConfiguration` for the configuration; `YieldWidgetElement` for the element.                                                                                                                                            |
| `tracking.trackEvent(event, properties)`                                            | The `yield-track` event: `detail` is `{ event, properties }`.                                                                                                                                                                      |
| `tracking.trackPageView(page, properties)`                                          | The `yield-page-view` event: `detail` is `{ page, properties }`.                                                                                                                                                                   |
| `SKTrackingConfig`                                                                  | `YieldWidgetEventMap["yield-track"]` and `YieldWidgetEventMap["yield-page-view"]`.                                                                                                                                                 |
| `onMountAnimationComplete`                                                          | The `yield-mount-animation-complete` event.                                                                                                                                                                                        |
| `SKApp` `children`                                                                  | Children with `slot="footer"`: they render below the widget's frame.                                                                                                                                                               |
| `<HelpModal modal={{ type }} customTrigger={…} />`                                  | Your own button (for example in the `footer` slot) that calls `element.openHelp(type)`. The help dialog opens inside the widget, in its theme.                                                                                     |
| `chainModal({ selectedChainId, chainIds, onSwitchChain })` (Zerion)                 | Your picker as a child with `slot="chain-picker"`. It reads the `yield-chain-state` event (`{ selectedChainId, chainIds }`) and calls `element.switchChain(chainId)`. Optional: without it, the widget shows its own picker there. |
| `theme`, `darkTheme`, `lightTheme`, `SKTheme`                                       | `appearance`. `darkTheme` is `appearance: { colorScheme: "dark" }`; `lightTheme` is the default. See [From `theme` to `appearance`](#from-theme-to-appearance).                                                                    |
| `dashboardVariant`                                                                  | `layout: "dashboard"` (attribute `layout="dashboard"`).                                                                                                                                                                            |
| `portalContainer`                                                                   | Delete it. Dialogs, menus and tooltips render inside the widget's shadow root.                                                                                                                                                     |
| `[data-rk="widget-container"]` selectors                                            | `yield-widget::part(frame)`. See [Slots and styling](#slots-and-styling).                                                                                                                                                          |
| Every other `[data-rk=…]` selector, and selectors on the widget's generated classes | Delete them. Page CSS does not reach inside the shadow root. Several of them already matched nothing in 0.0.x.                                                                                                                     |
| `customTranslations` under `dashboard.*`                                            | The renamed keys in [Renamed translation keys](#renamed-translation-keys). The old keys no longer apply.                                                                                                                           |
| `sendTransaction` resolving to a hash string                                        | `{ type: "success", txHash }`. See [Wallet adapter results](#wallet-adapter-results).                                                                                                                                              |
| `signMessage` resolving to a signature string                                       | `{ type: "success", signature }`.                                                                                                                                                                                                  |
| `SKTrackEvent` values never sent                                                    | Removed from the type: `"Yield selected"`, `"Import validator modal opened"`, `"Transaction not confirmed"`, `"Validator imported"`, `"system/initYield"`, `"system/initToken"`.                                                   |
| A rejected configuration was only logged                                            | Still logged, and also reported as `yield-config-error` with its issues. A value the widget drops or a change it ignores is a `yield-config-warning`. A widget failure is `yield-error`.                                           |
| Remounting to change a mount-time field                                             | Replace the element. The element reports the ignored change as `yield-config-warning`.                                                                                                                                             |
| A second widget on the page was allowed at your own risk                            | Refused: it shows a notice and dispatches `yield-error`. See [One widget per page](#one-widget-per-page).                                                                                                                          |
| React 19 peer dependency                                                            | None. `@stakekit/widget-react` peers on React 18 or later.                                                                                                                                                                         |

Unchanged: every other configuration field and its value type; the wallet,
transaction, token and tracking payload types (`SKWallet`, `SKTx`,
`SKTxMeta`, `SKExternalProviders`, `SKBorrowWallet`, `SKTrackEvent`,
`SKTrackPage`, …); the chain ID, `YieldCategory` and `YieldProviderId`
constants; the `customTranslations` rich-text tags (`<link0>`, `<bold>`);
and the terms-of-use storage key (see
[Skipping the terms dialog](#skipping-the-terms-dialog-tosaccepted)).

A removed property set on the element (such as `theme` or `tracking`) is
ignored without a warning: search your code for each name in the table above.

## Configuration

Every field of `YieldWidgetConfiguration` is a property of the element, named
as the old prop was (`apiKey`, `appearance`, `externalProviders`,
`validatorsConfig`, …). Each top-level string, boolean or enum field is also a
kebab-case attribute:

| Attribute                             | Property                           |
| ------------------------------------- | ---------------------------------- |
| `api-key`                             | `apiKey`                           |
| `base-url`                            | `baseUrl`                          |
| `borrow-api-url`                      | `borrowApiUrl`                     |
| `borrow-enabled`                      | `borrowEnabled`                    |
| `borrow-markets-scope`                | `borrowMarketsScope`               |
| `disable-auto-scroll-to-top`          | `disableAutoScrollToTop`           |
| `disable-init-layout-animation`       | `disableInitLayoutAnimation`       |
| `disable-injected-provider-discovery` | `disableInjectedProviderDiscovery` |
| `disable-resizing-input-font-size`    | `disableResizingInputFontSize`     |
| `hide-account-and-chain-selector`     | `hideAccountAndChainSelector`      |
| `hide-chain-selector`                 | `hideChainSelector`                |
| `hide-gas-fee`                        | `hideGasFee`                       |
| `hide-network-logo`                   | `hideNetworkLogo`                  |
| `initial-chain`                       | `initialChain` (a chain ID number) |
| `institutional-wallets`               | `institutionalWallets`             |
| `is-safe`                             | `isSafe`                           |
| `language`                            | `language`                         |
| `layout`                              | `layout`                           |
| `ton-connect-manifest-url`            | `tonConnectManifestUrl`            |
| `variant`                             | `variant`                          |
| `yield-grouping`                      | `yieldGrouping`                    |
| `yields-api-url`                      | `yieldsApiUrl`                     |

A boolean attribute is `true` when present and `false` when its value is
`"false"`. Objects, arrays and functions (`appearance`, `externalProviders`,
`mapWalletFn`, `tokenIconMapping`, …) are properties only.

- **Batching.** Writes made in the same task are applied together in a
  microtask and checked as one configuration, so a rule that spans fields
  (for example `borrowEnabled` with `layout: "dashboard"`) never sees half an
  update. The first mount also waits for that microtask, so you can append
  the element first and set its properties right after.
- **Unsetting.** Set a property to `undefined`, or remove its attribute.
  `null` is an invalid value.
- **Before the definition loads.** Properties set on the element before
  `<yield-widget>` is defined are applied when it upgrades.
- **Rejected values.** An invalid initial configuration shows the
  widget-unavailable notice and dispatches `yield-config-error`. An invalid
  update is rejected whole, with `yield-config-error`, and the widget keeps
  what it applied before. Invalid values inside `appearance`, and invalid or
  unknown-network entries in `validatorsConfig`, `chainIconMapping`,
  `preferredTokenYieldsPerNetwork` and `yieldProviderOrder`, are dropped with
  a `yield-config-warning`, and the rest applies.

Some fields are read once, as before. Changing one later keeps the first value
and dispatches `yield-config-warning`; replace the element to apply it:

| Read                    | Fields                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| At mount                | `apiKey`, `baseUrl`, `borrowApiUrl`, `borrowEnabled`, `yieldsApiUrl`                                                                                                                              |
| When the wallets start  | `chainIconMapping`, `disableInjectedProviderDiscovery`, `institutionalWallets`, `isSafe`, `mapWalletFn`, `tonConnectManifestUrl`, `walletPolicy`; a `variant` change that changes the wallet list |
| Presence fixed at mount | `externalProviders`: adding or removing it is a `yield-config-error`. Pass `currentAddress: ""` while the host wallet is disconnected.                                                            |

Everything else applies live.

## Events

Each event is a `CustomEvent` that bubbles and crosses shadow roots.
`YieldWidgetEventMap` types them, and `addEventListener` on a
`YieldWidgetElement` is typed by event name.

| Event                            | `detail`                                                       | When                                                                                                                                                                                    |
| -------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yield-track`                    | `{ event: SKTrackEvent, properties }`                          | A tracked action, with the same names and properties as `trackEvent` (`"Connected wallet"` still carries `address`).                                                                    |
| `yield-page-view`                | `{ page: SKTrackPage, properties }`                            | A tracked page, with the same names as `trackPageView`.                                                                                                                                 |
| `yield-mount-animation-complete` | `null`                                                         | The initial mount animation finished.                                                                                                                                                   |
| `yield-chain-state`              | `{ selectedChainId: number, chainIds: ReadonlyArray<number> }` | The connected wallet's chain, or the chains it can switch to, changed. Sent only while a wallet that can switch chains is connected.                                                    |
| `yield-config-error`             | `{ issues: ReadonlyArray<{ path, message }> }`                 | The configuration was rejected, or a change cannot apply.                                                                                                                               |
| `yield-config-warning`           | `{ path, message }`                                            | A value was dropped or a change ignored; the rest applies. Also sent for a `switchChain` or `openHelp` argument the widget cannot use. A configuration warning is sent once per widget. |
| `yield-error`                    | `{ message }`                                                  | The widget failed, or does not render (a second widget on the page).                                                                                                                    |

`properties` is always an object. Listen before the element is defined, or
before you append it, to catch the first events.

## Methods

| Method                                             | Replaces                       | Notes                                                                                                                                    |
| -------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `switchChain(chainId: number)`                     | `chainModal`'s `onSwitchChain` | Switches the connected wallet to one of `yield-chain-state`'s `chainIds`. Any other chain is a `yield-config-warning`.                   |
| `openHelp(type: "getInTouch" \| "whatIsStakeKit")` | `HelpModal`                    | Opens the help dialog inside the widget and dispatches `yield-track` `"Help modal opened"`. Any other value is a `yield-config-warning`. |

Both run after any configuration writes of the same task.

## Slots and styling

| Slot           | Replaces           | Shows                                                                                                                                                                                                                                                   |
| -------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `footer`       | `SKApp` `children` | Below the widget's frame.                                                                                                                                                                                                                               |
| `chain-picker` | `chainModal`       | In place of the widget's network picker, for a variant that hides the header's wallet controls (`zerion`), on the Earn and Positions pages, while a wallet that can switch chains is connected. Without a slotted child, the widget's own picker shows. |

The only styling hook is the `frame` part: the widget's rounded canvas. Style
its background, border, shadow, size and margin from page CSS with
`yield-widget::part(frame) { … }`. The `yield-widget` element itself is an
ordinary box you can size and position. For colors, radii, control heights and
fonts, use `appearance`. The widget's CSS custom properties, class names,
`data-*` attributes and `data-testid` values are not part of the contract and
can change in any release.

| 0.0.x selector                                                                                                                                                                                                    | 1.0                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `[data-rk="widget-container"]`                                                                                                                                                                                    | `yield-widget::part(frame)`            |
| `[data-rk="chain-modal-container"]`, `account-modal-container`, `chain-modal`, `header`, `tabs-section`, `page-container`, `footer-button-primary`, `footer-button-secondary`, and the other live `data-rk` hooks | No replacement; use `appearance`.      |
| `[data-rk="stakekit"]`, `stake-token-section`, `stake-yield-section`, `select-validator-*`, `stake-token-section-max-button`, `token-network-logo`, `widget-wrapper`, generated class names                       | Delete: they matched nothing in 0.0.x. |

Escape pressed inside the widget while one of its dialogs or menus is open
closes the topmost one and stops there: a host dialog around the widget does
not close with it.

## From `theme` to `appearance`

`appearance` takes a `colorScheme` (`"light"`, `"dark"` or `"system"`) and
values per color scheme. 0.0.x carried these `theme` values over to
`appearance`; 1.0 reads only `appearance`. Put each value under
`colors.light` or `colors.dark` to match the scheme your theme was for. Where
several theme values map to one setting, the first one you customized won;
the rest no longer apply.

| `theme` value                                                                                                                                                                                | `appearance` setting                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `color.background`, `color.primary`, `color.modalBodyBackground`, `color.secondaryButtonBackground`                                                                                          | `colors.<scheme>.background`                                     |
| `color.backgroundMuted`, `color.stakeSectionBackground`, `color.tokenSelectBackground`, `color.summaryItemBackground`, `color.dashboardDetailsSectionBackground`, `color.skeletonLoaderBase` | `colors.<scheme>.surface`                                        |
| `color.tokenSelectHoverBackground`, `color.skeletonLoaderHighlight`                                                                                                                          | `colors.<scheme>.surfaceHover`                                   |
| `color.dropdownBackground`                                                                                                                                                                   | `colors.<scheme>.surfaceRaised`                                  |
| `color.tabBorder`                                                                                                                                                                            | `colors.<scheme>.border`                                         |
| `color.tokenSelectBorder`                                                                                                                                                                    | `colors.<scheme>.borderStrong`                                   |
| `color.text`, `color.tokenSelect`, `color.secondaryButtonColor`, `color.smallButtonColor`                                                                                                    | `colors.<scheme>.text`                                           |
| `color.textMuted`                                                                                                                                                                            | `colors.<scheme>.textMuted`                                      |
| `color.primaryButtonBackground`, `color.accent`                                                                                                                                              | `colors.<scheme>.accent`                                         |
| `color.primaryButtonColor`                                                                                                                                                                   | `colors.<scheme>.onAccent`                                       |
| `color.smallLightButtonBackground`                                                                                                                                                           | `colors.<scheme>.accentSoft`                                     |
| `color.smallLightButtonColor`                                                                                                                                                                | `colors.<scheme>.accentText`                                     |
| `color.statusSuccess`, `color.positionsRewardRate`, `color.positionsClaimRewardsBackground`, `color.selectValidatorMultiSelectedBackground`                                                  | `colors.<scheme>.success`                                        |
| `color.statusWarning`, `color.positionsPendingBackground`                                                                                                                                    | `colors.<scheme>.warning`                                        |
| `color.warningBoxBackground`                                                                                                                                                                 | `colors.<scheme>.warningSoft`                                    |
| `color.textDanger`, `color.errorBoxBackground`, `color.positionsActionRequiredBackground`                                                                                                    | `colors.<scheme>.danger`                                         |
| `color.modalOverlayBackground`                                                                                                                                                               | `colors.<scheme>.scrim`                                          |
| `font.body`                                                                                                                                                                                  | `font.sans`                                                      |
| `fontWeight.normal`, `fontWeight.medium`, `fontWeight.semibold`                                                                                                                              | `fontWeight.regular`, `fontWeight.medium`, `fontWeight.semibold` |
| `borderRadius.baseContract.primaryButton`, `borderRadius.baseContract.secondaryButton`                                                                                                       | `radius.control`                                                 |
| `borderRadius.baseContract.xl`                                                                                                                                                               | `radius.card`                                                    |
| `borderRadius.baseContract["2xl"]`                                                                                                                                                           | `radius.overlay`                                                 |
| `borderRadius.baseContract.widgetBorderRadius`                                                                                                                                               | `radius.shell`                                                   |
| `space.buttonMinHeight`                                                                                                                                                                      | `controlHeight.lg`                                               |
| Any other `theme` value                                                                                                                                                                      | None                                                             |

Setting `accent` alone also adjusts `accentHover`, `accentSoft`, `accentText`
and `focusRing`; setting `success`, `warning`, `danger` or `info` adjusts its
soft tint. A font your theme named must be loaded by the page (an
`@font-face` on the page applies inside the widget).

## Renamed translation keys

`customTranslations` keeps its shape and its rich-text tags. The keys under
`dashboard.*` moved to the namespace of the part that shows them, and 1.0 no
longer reads the old ones:

| 0.0.x key                                               | 1.0 key                               |
| ------------------------------------------------------- | ------------------------------------- |
| `dashboard.details.tabs.*`                              | `tabs.*`                              |
| `dashboard.details.positions_sections.*`                | `positions.sections.*`                |
| `dashboard.details.my_positions`                        | `positions.my_positions`              |
| `dashboard.details.positions_active` (`_one`, `_other`) | `positions.active` (`_one`, `_other`) |
| `dashboard.details.positions_connect_wallet`            | `positions.connect_wallet_prompt`     |
| `dashboard.details.positions_partial_error`             | `positions.partial_error`             |
| `dashboard.details.activity_connect_wallet`             | `activity.connect_wallet`             |
| `dashboard.borrow.*`                                    | `borrow.*`                            |
| `dashboard.earn_details.*`                              | `earn_details.*`                      |
| `dashboard.overview.*`                                  | `portfolio.*`                         |
| `dashboard.position_details.*`                          | `position_details.*`                  |
| `dashboard.split_view.*`                                | `split_view.*`                        |

Plural and context forms (`_one`, `_other`, …) move with their key.

## Tracking

`yield-track` and `yield-page-view` carry the names and properties
`tracking.trackEvent` and `tracking.trackPageView` received, so an analytics
mapping keyed on them keeps working. See
[Changes your users will notice](#changes-your-users-will-notice) for page
views that are now reported once, or reported where 0.0.x missed them.

## Wallet adapter results

A bare string is no longer an `externalProviders` wallet result, in the types
or at runtime: the call fails, and the element dispatches `yield-config-error`
naming the callback (`externalProviders.provider.sendTransaction`). Return the
tagged result:

| Callback          | 0.0.x              | 1.0                                                                                                |
| ----------------- | ------------------ | -------------------------------------------------------------------------------------------------- |
| `sendTransaction` | `return txHash`    | `return { type: "success", txHash }`; `{ type: "cancelled" }`; `{ type: "error", error, txHash? }` |
| `signMessage`     | `return signature` | `return { type: "success", signature }`; `{ type: "cancelled" }`; `{ type: "error", error }`       |

In an `error`, include `txHash` whenever the transaction was broadcast before
the failure: the widget then follows that transaction instead of asking to
sign it again.

## Hosts

These snippets come from the example hosts in the widget repository, which
the widget's checks build against the packed package and load in a browser.
Each example connects a read-only demo wallet through
`externalProviders`, drives `switchChain` from a network picker beside the
widget, and opens help from a `footer` button. Leave out what you do not
need.

### React

`@stakekit/widget-react` wraps the element for React 18 and 19:

```sh
pnpm add @stakekit/widget-react
```

`<YieldWidget>` takes each configuration field as a prop and sets it as the
element's property when it changes. Each event is an `on<Event>` callback
that receives the event's `detail` (`onTrack`, `onPageView`,
`onMountAnimationComplete`, `onChainState`, `onConfigError`,
`onConfigWarning`, `onError`). `chainPicker` and `footer` render into the
slots, and the ref is the element, for `switchChain` and `openHelp`.
Importing the package defines `<yield-widget>`:

```tsx
import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetElement,
  type YieldWidgetEventDetails,
} from "@stakekit/widget";
// Defines <yield-widget> on import.
import { YieldWidget } from "@stakekit/widget-react";
import { useMemo, useRef, useState } from "react";

import { demoWallet } from "./demo-wallet.ts";

type ChainState = YieldWidgetEventDetails["chainState"];

export const App = () => {
  const widget = useRef<YieldWidgetElement>(null);
  const [walletChain, setWalletChain] = useState<SupportedSKChainIds>(
    EvmChainIds.Ethereum
  );
  const [chainState, setChainState] = useState<ChainState | null>(null);
  // The host wallet follows the chain the widget switches it to.
  const wallet = useMemo(
    () => demoWallet(walletChain, setWalletChain),
    [walletChain]
  );

  return (
    <main>
      <label>
        Wallet network{" "}
        <select
          value={chainState?.selectedChainId ?? ""}
          onChange={(event) =>
            widget.current?.switchChain(Number(event.target.value))
          }
        >
          {chainState?.chainIds.map((chainId) => (
            <option key={chainId} value={chainId}>
              {chainId}
            </option>
          ))}
        </select>
      </label>
      <YieldWidget
        ref={widget}
        apiKey={import.meta.env.VITE_API_KEY ?? ""}
        layout="dashboard"
        appearance={{ colorScheme: "dark" }}
        externalProviders={wallet}
        onChainState={setChainState}
        onTrack={(detail) => console.log("track", detail)}
        onPageView={(detail) => console.log("page view", detail)}
        footer={
          <button
            type="button"
            onClick={() => widget.current?.openHelp("getInTouch")}
          >
            Contact support
          </button>
        }
      />
    </main>
  );
};
```

To render the element yourself on React 19, which sets a defined custom
element's props as properties and attaches `on<event-name>` props
(`onyield-chain-state`) as listeners, import `/define` before the first
render and type `<yield-widget>` in JSX with
`import type {} from "@stakekit/widget/jsx"` (Preact:
`@stakekit/widget/jsx/preact`; Solid, with `on:yield-*` props:
`@stakekit/widget/jsx/solid`). React 18 sets JSX props on a custom element
as attributes and attaches no custom event listeners: use `<YieldWidget>`.

### Next.js

`<YieldWidget>` is a client component (its module starts with
`"use client"`) and renders nothing on the server, so render it from any
client component, without `next/dynamic`. The element appears after
hydration:

```tsx
"use client";

import { YieldWidget } from "@stakekit/widget-react";

export const Widget = () => (
  <YieldWidget
    apiKey={process.env.NEXT_PUBLIC_API_KEY ?? ""}
    layout="dashboard"
  />
);
```

The example host's `widget.tsx` is the [React](#react) component above, with
`"use client";` as its first line and `process.env.NEXT_PUBLIC_API_KEY` for
the API key.

### Angular

Install `@stakekit/widget-angular` (Angular 17.3 or newer) and import
`YieldWidgetDirective` where you render `<yield-widget>`. The directive
defines the element once it has set its first inputs (so a server-rendered tag
upgrades configured), declares every configuration field as a typed input
(required where the field is, as `apiKey`) and every `yield-*` event as an
output emitting its `detail` (`(chainState)`, `(track)`, `(pageView)`, …), and
exports `switchChain` and `openHelp` as `yieldWidget`. Strict templates check
each binding; no `CUSTOM_ELEMENTS_SCHEMA` and no `/define` import.

```ts
import { Component, computed, signal } from "@angular/core";
import {
  EvmChainIds,
  type SKAppearance,
  type SupportedSKChainIds,
  type YieldWidgetEventDetails,
} from "@stakekit/widget";
import { YieldWidgetDirective } from "@stakekit/widget-angular";

import { demoWallet } from "./demo-wallet";

// Replaced at build time from `VITE_API_KEY` by `ng build --define`.
declare const SK_API_KEY: string;

@Component({
  selector: "app-root",
  imports: [YieldWidgetDirective],
  template: `
    <label>
      Wallet network
      <select #network (change)="widget.switchChain(+network.value)">
        @for (chainId of chainState()?.chainIds ?? []; track chainId) {
          <option
            [value]="chainId"
            [selected]="chainId === chainState()?.selectedChainId"
          >
            {{ chainId }}
          </option>
        }
      </select>
    </label>
    <yield-widget
      #widget="yieldWidget"
      [apiKey]="apiKey"
      layout="dashboard"
      [appearance]="appearance"
      [externalProviders]="wallet()"
      (chainState)="chainState.set($event)"
      (track)="log('track', $event)"
      (pageView)="log('page view', $event)"
    >
      <button
        slot="footer"
        type="button"
        (click)="widget.openHelp('getInTouch')"
      >
        Contact support
      </button>
    </yield-widget>
  `,
})
export class App {
  readonly apiKey = SK_API_KEY;
  readonly appearance: SKAppearance = { colorScheme: "dark" };
  // The host wallet follows the chain the widget switches it to.
  private readonly walletChain = signal<SupportedSKChainIds>(
    EvmChainIds.Ethereum
  );
  readonly wallet = computed(() =>
    demoWallet(this.walletChain(), (chainId) => this.walletChain.set(chainId))
  );
  readonly chainState = signal<YieldWidgetEventDetails["chainState"] | null>(
    null
  );

  log(label: string, detail: unknown) {
    console.log(label, detail);
  }
}
```

An input you don't bind leaves its property alone; binding `undefined` clears
it. Children keep their `slot` attribute, so `slot="chain-picker"` and
`slot="footer"` fill the element's slots.

Without the wrapper, use the element directly: import
`@stakekit/widget/define` in `main.ts`, add `CUSTOM_ELEMENTS_SCHEMA` to the
component's `schemas`, and listen to the `yield-*` events (`$event` is the
`CustomEvent`).

### Vue

Install the Vue component, `@stakekit/widget-vue`, beside the widget:

```sh
pnpm add @stakekit/widget@^1 @stakekit/widget-vue
```

`<YieldWidget>` renders `<yield-widget>` and defines it when it first mounts,
after setting its properties (so a server-rendered tag upgrades configured);
Vue needs no `isCustomElement` option. Its props are the configuration fields
(typed, in camelCase or kebab-case), its events the `yield-*` events without
the prefix, emitted with the event's `detail` (`@chain-state`, `@track`,
`@page-view`, `@config-error`, …), its slots `#chain-picker` and `#footer`,
and a template ref reaches `switchChain`, `openHelp` and `element`, the
rendered `<yield-widget>`. `vue-tsc` checks all of them in your templates.

```vue
<script setup lang="ts">
import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetEventDetails,
} from "@stakekit/widget";
import { YieldWidget } from "@stakekit/widget-vue";
import { computed, ref, useTemplateRef } from "vue";

import { demoWallet } from "./demo-wallet.ts";

const apiKey = import.meta.env.VITE_API_KEY ?? "";
const widget = useTemplateRef("widget");
const walletChain = ref<SupportedSKChainIds>(EvmChainIds.Ethereum);
const chainState = ref<YieldWidgetEventDetails["chainState"] | null>(null);
// The host wallet follows the chain the widget switches it to.
const wallet = computed(() =>
  demoWallet(walletChain.value, (chainId) => {
    walletChain.value = chainId;
  })
);

const selectNetwork = (event: Event) => {
  if (event.target instanceof HTMLSelectElement) {
    widget.value?.switchChain(Number(event.target.value));
  }
};
</script>

<template>
  <main>
    <label>
      Wallet network
      <select
        :value="chainState?.selectedChainId ?? ''"
        @change="selectNetwork"
      >
        <option
          v-for="chainId in chainState?.chainIds ?? []"
          :key="chainId"
          :value="chainId"
        >
          {{ chainId }}
        </option>
      </select>
    </label>
    <YieldWidget
      ref="widget"
      :api-key="apiKey"
      layout="dashboard"
      :appearance="{ colorScheme: 'dark' }"
      :external-providers="wallet"
      @chain-state="chainState = $event"
      @track="console.log('track', $event)"
      @page-view="console.log('page view', $event)"
    >
      <template #footer>
        <button type="button" @click="widget?.openHelp('getInTouch')">
          Contact support
        </button>
      </template>
    </YieldWidget>
  </main>
</template>
```

Without the component, use the element directly: tell Vue's template
compiler that `yield-widget` is a custom element
(`vue({ template: { compilerOptions: { isCustomElement: (tag) => tag ===
"yield-widget" } } })` in `vite.config.ts`), import
`@stakekit/widget/define` before Vue renders it, bind the configuration in
camelCase (`:apiKey`, `:externalProviders`, which Vue sets as properties),
listen with `@yield-chain-state` and read `$event.detail`, and put
`slot="footer"` on the footer content.

### Svelte

Use `<YieldWidget>` from `@stakekit/widget-svelte`, a Svelte 5 component
over the element:

```sh
pnpm add @stakekit/widget@^1 @stakekit/widget-svelte
```

Every Host Configuration field is a typed prop, written to the element as a
property: a prop you leave out is never written, and one that becomes
`undefined` clears the property. Each event is a callback prop, `on` and the
event's name (as in React), called with the event's `detail`: `onTrack`,
`onPageView`, `onMountAnimationComplete`, `onChainState`, `onConfigError`,
`onConfigWarning`, `onError`. The `chainPicker` and `footer` snippets fill the
slots. `switchChain` and `openHelp` are exported from the component
(`bind:this`), and `bind:element` gives the element. Other attributes
(`class`, `style`, `id`) go to the element. The first component to mount
defines `<yield-widget>`, after setting its properties; a server render
(SvelteKit) writes the bare tag, and hydration configures it before it
upgrades.

```svelte
<script lang="ts">
  import {
    EvmChainIds,
    type SupportedSKChainIds,
    type YieldWidgetEventDetails,
  } from "@stakekit/widget";
  import { YieldWidget } from "@stakekit/widget-svelte";

  import { demoWallet } from "./demo-wallet.ts";

  let widget = $state<ReturnType<typeof YieldWidget>>();
  let walletChain = $state<SupportedSKChainIds>(EvmChainIds.Ethereum);
  let chainState = $state<YieldWidgetEventDetails["chainState"]>();
  // The host wallet follows the chain the widget switches it to.
  const wallet = $derived(
    demoWallet(walletChain, (chainId) => {
      walletChain = chainId;
    })
  );
</script>

<main>
  <label>
    Wallet network
    <select
      value={chainState?.selectedChainId ?? ""}
      onchange={(event) =>
        widget?.switchChain(Number(event.currentTarget.value))}
    >
      {#each chainState?.chainIds ?? [] as chainId (chainId)}
        <option value={chainId}>{chainId}</option>
      {/each}
    </select>
  </label>
  <YieldWidget
    bind:this={widget}
    apiKey={import.meta.env.VITE_API_KEY ?? ""}
    layout="dashboard"
    appearance={{ colorScheme: "dark" }}
    externalProviders={wallet}
    onChainState={(detail) => (chainState = detail)}
    onTrack={(detail) => console.log("track", detail)}
    onPageView={(detail) => console.log("page view", detail)}
  >
    {#snippet footer()}
      <button type="button" onclick={() => widget?.openHelp("getInTouch")}>
        Contact support
      </button>
    {/snippet}
  </YieldWidget>
</main>
```

To use the raw element instead, import `@stakekit/widget/define` before the
first render and type it in templates with the package's
`svelteHTML.IntrinsicElements` declaration (properties, and `yield-*` events
as `onyield-*` attributes), in a `.d.ts` file of your app such as
`src/app.d.ts`:

```ts
/// <reference types="@stakekit/widget-svelte/elements" />
```

```svelte
<yield-widget
  apiKey="…"
  layout="dashboard"
  onyield-chain-state={(event) => console.log(event.detail.chainIds)}
></yield-widget>
```

### Plain HTML

With a bundler, write the markup and set the rest from a module:

```html
<main>
  <label>
    Wallet network
    <select id="wallet-network"></select>
  </label>
  <yield-widget layout="dashboard">
    <button slot="footer" type="button" id="contact-support">
      Contact support
    </button>
  </yield-widget>
</main>
<script type="module" src="/src/main.ts"></script>
```

```ts
// Defines <yield-widget> on import.
import "@stakekit/widget/define";
import { EvmChainIds, type SupportedSKChainIds } from "@stakekit/widget";

import { demoWallet } from "./demo-wallet.ts";

const widget = document.querySelector("yield-widget");
const networks = document.querySelector<HTMLSelectElement>("#wallet-network");
const support = document.querySelector("#contact-support");
if (!widget || !networks || !support) throw new Error("Missing host markup");

// The host wallet follows the chain the widget switches it to.
const connectWallet = (chainId: SupportedSKChainIds) => {
  widget.externalProviders = demoWallet(chainId, connectWallet);
};

// Writes in one task are checked together, as one Host Configuration.
widget.apiKey = import.meta.env.VITE_API_KEY ?? "";
widget.appearance = { colorScheme: "dark" };
connectWallet(EvmChainIds.Ethereum);

widget.addEventListener("yield-chain-state", ({ detail }) => {
  networks.replaceChildren(
    ...detail.chainIds.map(
      (chainId) =>
        new Option(
          String(chainId),
          String(chainId),
          false,
          chainId === detail.selectedChainId
        )
    )
  );
});
widget.addEventListener("yield-track", ({ detail }) => {
  console.log("track", detail);
});
widget.addEventListener("yield-page-view", ({ detail }) => {
  console.log("page view", detail);
});

networks.addEventListener("change", () => {
  widget.switchChain(Number(networks.value));
});
support.addEventListener("click", () => {
  widget.openHelp("getInTouch");
});
```

The demo wallet the examples share, as a starting point for your own
`externalProviders` adapter:

```ts
import {
  EvmChainIds,
  type SKExternalProviders,
  type SupportedSKChainIds,
} from "@stakekit/widget";

const supportedChainIds: Array<SupportedSKChainIds> = [
  EvmChainIds.Ethereum,
  EvmChainIds.Optimism,
];

const refuse = () =>
  Promise.reject(new Error("The demo wallet does not sign."));

/**
 * A read-only host wallet on Ethereum and Optimism, passed as
 * `externalProviders`: the widget shows it as the connected wallet and asks
 * it to switch chains. Replace it with your wallet's adapter.
 */
export const demoWallet = (
  currentChain: SupportedSKChainIds,
  onSwitchChain: (chainId: SupportedSKChainIds) => void
): SKExternalProviders => ({
  type: "generic",
  currentAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
  currentChain,
  supportedChainIds,
  provider: {
    switchChain: async (chainId) => {
      const chain = supportedChainIds.find((id) => id === chainId);
      if (chain === undefined) {
        throw new Error(`The demo wallet cannot switch to chain ${chainId}.`);
      }
      onSwitchChain(chain);
    },
    signMessage: refuse,
    sendTransaction: refuse,
  },
});
```

### CDN

Without a bundler, load `dist/yield-widget.js` as a module. Configure the
element in a script that runs before it: properties set before the
definition are applied when the element upgrades, so it mounts with the
wallet, and your listeners catch the first events.

```html
<main>
  <label>
    Wallet network
    <select id="wallet-network"></select>
  </label>
  <yield-widget api-key="__YOUR_API_KEY__" layout="dashboard">
    <button slot="footer" type="button" id="contact-support">
      Contact support
    </button>
  </yield-widget>
</main>
<!-- Runs first: properties set before the widget is defined are applied
when it upgrades, so it mounts with the wallet (adding one later is a
yield-config-error). Event listeners also catch the first events. -->
<script type="module">
  const widget = document.querySelector("yield-widget");
  const networks = document.querySelector("#wallet-network");
  const support = document.querySelector("#contact-support");

  const reject = () =>
    Promise.reject(new Error("The demo wallet does not sign."));

  // A read-only host wallet on Ethereum (1) and Optimism (10): the widget
  // shows it as the connected wallet and asks it to switch chains, and it
  // follows. Replace it with your wallet's adapter.
  const connectWallet = (currentChain) => {
    widget.externalProviders = {
      type: "generic",
      currentAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      currentChain,
      supportedChainIds: [1, 10],
      provider: {
        switchChain: async (chainId) => connectWallet(chainId),
        signMessage: reject,
        sendTransaction: reject,
      },
    };
  };

  widget.appearance = { colorScheme: "dark" };
  connectWallet(1);

  widget.addEventListener("yield-chain-state", ({ detail }) => {
    networks.replaceChildren(
      ...detail.chainIds.map(
        (chainId) =>
          new Option(
            String(chainId),
            String(chainId),
            false,
            chainId === detail.selectedChainId
          )
      )
    );
  });
  widget.addEventListener("yield-track", ({ detail }) => {
    console.log("track", detail);
  });
  widget.addEventListener("yield-page-view", ({ detail }) => {
    console.log("page view", detail);
  });

  networks.addEventListener("change", () => {
    widget.switchChain(Number(networks.value));
  });
  support.addEventListener("click", () => {
    widget.openHelp("getInTouch");
  });
</script>
<!-- Defines <yield-widget>; its chunks load from beside it. -->
<script
  type="module"
  src="https://unpkg.com/@stakekit/widget@1/dist/yield-widget.js"
></script>
```

## One widget per page

One `<yield-widget>` per document is supported. A second one connected while
the first is on the page renders an "only one widget per page" notice instead
of the widget and dispatches `yield-error`; the first keeps working. Remove
the first element before adding another: the new one then mounts normally,
even within the same task.

## Server rendering

The widget does not render on the server. A server can emit an empty
`<yield-widget>` tag (with attributes); it renders in the browser once the
definition loads. Load the definition on the client only. The package root
and `/define` import on a server without side effects, and
`@stakekit/widget-react` renders nothing there (see [Next.js](#nextjs)).

## Supported browsers

Safari 17, Chrome 114 and Firefox 125, and later versions.

## Known limitation: wallet connection inside a host's modal dialog

Wallet SDK modals (WalletConnect/Reown AppKit, TON Connect, and the Solana
and Stellar wallet pickers) render into the page's `body`, outside the
widget. When the widget sits inside a host's **modal** dialog (`showModal()`,
or a modal Radix or Base UI dialog), that dialog makes the rest of the page
inert or treats presses there as outside presses: the wallet modal may not
take presses or focus, and a press inside it or Escape may close your dialog
and remove the widget.

Do not host the widget in a modal dialog, or make that dialog non-modal. A
host that connects its own wallet through `externalProviders` opens no wallet
SDK modal from the widget. The widget's own dialogs and menus work inside a
host dialog, and Escape inside the widget does not close it.

## Skipping the terms dialog (`tosAccepted`)

With `variant: "utila"`, the widget asks the user to accept its terms of use
once per device and stores the answer in `localStorage` under
`sk-widget@1//tosAccepted`, as 0.0.x did. A host that has already collected
the user's acceptance can skip the dialog by setting that key to `"true"`
before the widget mounts:
`localStorage.setItem("sk-widget@1//tosAccepted", "true")`.

## Changes your users will notice

- **Second widget.** A second widget on the page shows a notice instead of
  running beside the first.
- **Sheets on narrow screens.** A dialog shown as a bottom sheet closes when
  swiped down past half its height or flicked down (it took 30% before).
- **Borrow form.** Like Earn's, Borrow's entry form keeps what the user
  entered when they leave the page and come back.
- **Lists in pickers.** An option holds no second control: the yield list's
  risk badge has no hover hint (the rating is read with the option), and the
  validator list has no copy-address button (the address shows with the
  validator's details).
- **Keyboard.** Tab into a group of toggles (chips, segmented controls) lands
  on its first enabled item, not on the selected one.
- **Host wallet changes.** After the host disconnects its wallet and sets a
  new address, the widget no longer reopens the network dialog.
- **Wallet sessions.** The widget keeps its wallet state under its own keys
  (`sk-widget@1//wagmi.*` and its own WalletConnect and TonConnect storage),
  apart from a wagmi, WalletConnect or TonConnect integration of your page.
  So a wallet connected in 0.0.x is not reconnected after the upgrade: users
  connect it once more. Disconnecting in the widget clears only the widget's
  wallet storage; 0.0.x deleted every IndexedDB database of your origin.
- **Page views** (`yield-page-view`):
  - each page view is reported once; 0.0.x reported every view after the
    first twice in a row;
  - the dashboard layout's Earn page reports `"Earn"`, and its position page
    reports `"Position details"`; 0.0.x reported neither.
