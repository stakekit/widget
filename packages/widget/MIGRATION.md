# Migrating to `@stakekit/widget` 1.0

Version 1.0 replaces the React component `SKApp` and the bundled renderer
`renderSKWidget` with one custom element, `<yield-widget>`. React, Angular,
Vue and plain pages all use the same element: you set `config` or individual
properties or attributes, listen to `yield-*` DOM events, call three methods,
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
- [Wallet adapter results](#wallet-adapter-results),
  [host wallet contract](#host-wallet-contract)
- [Hosts](#hosts): [React 19](#react-19), [Next.js](#nextjs),
  [Angular](#angular), [Vue](#vue), [plain HTML](#plain-html),
  [CDN](#cdn)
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

| Entry                                          | What it does                                                                                                                                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@stakekit/widget`                             | No side effects. Types, the constants `EvmChainIds`, `MiscChainIds`, `SubstrateChainIds`, `YieldCategory` and `YieldProviderId` and `defineYieldWidget()`, which defines the element and returns its class. |
| `@stakekit/widget/define`                      | Defines `<yield-widget>` when imported. Its types register the element in `HTMLElementTagNameMap`, so `document.querySelector("yield-widget")` is typed.                                                    |
| `dist/yield-widget.js` (a file in the package) | The same as `/define`, as a file for a `<script type="module">` from a CDN. Its chunks load from beside it.                                                                                                 |

The widget has no React runtime dependency or framework wrappers. React 19
hosts can opt into JSX declarations with a type-only import of
`@stakekit/widget/react`. Editors can discover the Custom Elements Manifest
through the package's `customElements` field.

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
| `onExternalRequestUntracked` on your `SKWallet`                                     | The `yield-external-request-untracked` event: `detail` is the same `{ externalId, transactionId, status }`. `getTransactionStatus` is unchanged.                                                                                   |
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
| `SKExternalProviders`, `SKWallet`, `SKTransactionResult`, `SKTxMeta`                | The same, with wider chain IDs and new optional members, as is `SKBorrowTxMeta`. See [Host wallet contract](#host-wallet-contract).                                                                                                |
| IRISnet's Cosmos chain ID `irishub-1`                                               | `irishub-2`, if your wallet integration uses the chain ID. The Yield network name stays `irisnet`.                                                                                                                                 |
| React 19 peer dependency                                                            | None.                                                                                                                                                                                                                              |

Unchanged: every other configuration field and its value type; the
transaction and token payload types (`SKTx`, `SKBorrowTx`, `SKToken`, …) and
`SKTrackPage`; the chain ID, `YieldCategory` and `YieldProviderId` constants;
the `customTranslations` rich-text tags (`<link0>`, `<bold>`);
and the terms-of-use storage key (see
[Skipping the terms dialog](#skipping-the-terms-dialog-tosaccepted)).

A removed property set on the element (such as `theme` or `tracking`) is
ignored without a warning: search your code for each name in the table above.

## Configuration

Prefer `config` for a complete Host Configuration. TypeScript checks the
whole object, including relationships between fields. Use `update()` for
live changes; its argument is `YieldWidgetUpdate`.

```ts
import "@stakekit/widget/define";
import type { YieldWidgetConfiguration } from "@stakekit/widget";

const widget = document.createElement("yield-widget");
const config = {
  apiKey: "your-api-key",
  layout: "dashboard",
  borrowEnabled: true,
} satisfies YieldWidgetConfiguration;
widget.config = config;
document.body.append(widget);
widget.update({ language: "fr" });
```

- Borrow needs `layout: "dashboard"` and `yieldGrouping: "category"` (the
  dashboard default). If you supply a wallet, it must implement
  `SKBorrowWallet`. The widget checks every required wallet method when it
  receives a provider and reports missing or non-callable methods by path.
- Neither `institutionalWallets: true` nor `variant: "finery"` can be combined
  with `externalProviders`.
- `config` replaces all requested values, including those supplied by
  attributes. `update()` replaces only the fields it names, not individual
  keys inside them. Properties, attributes and objects share one batch; later
  writes win. On upgrade, existing attributes apply first, then `config`, then
  individual properties set before definition.
- Reading `config` returns a shallow snapshot of requested fields, not
  resolved defaults. That includes a rejected update, which the widget
  remembers (see **Rejected values**). Ignored changes still trigger the
  read-time rules below.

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
  what it applied before. It remembers what you asked for: the next write that
  makes the whole configuration valid applies all of it, and until then each
  batch of writes is rejected and reported again. An `update()` patch that is
  invalid by itself, such as one with a mount-time field, and adding or
  removing `externalProviders` leave nothing behind. Invalid values inside
  `appearance`, and invalid or unknown-network entries in `validatorsConfig`,
  `chainIconMapping`, `preferredTokenYieldsPerNetwork` and
  `yieldProviderOrder`, are dropped with a `yield-config-warning`, and the rest
  applies. So are the `externalProviders.supportedChainIds` the widget doesn't
  support.
- **Host wallet chains.** `externalProviders.currentChain` and
  `supportedChainIds` accept any chain ID, typed `number`; 0.0.x rejected the
  configuration for one it didn't know. Pass the chain your wallet is really
  on. On an unsupported one, the widget shows the account and asks for no
  signature until the wallet changes chain. A list that leaves no supported
  chain is a `yield-config-error`.

Some fields are read once, as before. Changing one later keeps the first value
and dispatches `yield-config-warning`; replace the element to apply it:

| Read                    | Fields                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| At mount                | `apiKey`, `baseUrl`, `borrowApiUrl`, `borrowEnabled`, `yieldsApiUrl`                                                                                                                              |
| When the wallets start  | `chainIconMapping`, `disableInjectedProviderDiscovery`, `institutionalWallets`, `isSafe`, `mapWalletFn`, `tonConnectManifestUrl`, `walletPolicy`; a `variant` change that changes the wallet list |
| Presence fixed at mount | `externalProviders`: adding or removing it is a `yield-config-error`. Pass `currentAddress: ""` while the host wallet is disconnected.                                                            |

Everything else applies live. A changed `layout` waits while the user is on a
transaction's steps or its result, and applies once they leave. The rest of the
same update applies at once.

The widget still reads its starting point from the page's URL (`tab`, `token`,
`network`, `yieldId`, `validator`, `balanceId`, `pendingaction`, `accountId`);
the README lists the [URL parameters](../../README.md#url-parameters). `embed`
turns on Ledger Live mode only as `embed=true` or `embed=1`; in 0.0.x any value
did, even `embed=false`.

## Events

Each event is a `CustomEvent` that bubbles and crosses shadow roots.
`YieldWidgetEventMap` types them, and `addEventListener` on a
`YieldWidgetElement` is typed by event name.

| Event                              | `detail`                                                       | When                                                                                                                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yield-track`                      | `{ event: SKTrackEvent, properties }`                          | A tracked action, with the same names and properties as `trackEvent` (`"Connected wallet"` still carries `address`).                                                                                                                                          |
| `yield-page-view`                  | `{ page: SKTrackPage, properties }`                            | A tracked page, with the same names as `trackPageView`.                                                                                                                                                                                                       |
| `yield-mount-animation-complete`   | `null`                                                         | The initial mount animation finished.                                                                                                                                                                                                                         |
| `yield-chain-state`                | `{ selectedChainId: number, chainIds: ReadonlyArray<number> }` | The connected wallet's chain, or the chains it can switch to, changed. Sent only while a wallet that can switch chains is connected. With `?network=` or `?yieldId=` it can report the wallet's old network first, then the new one once the wallet switches. |
| `yield-config-error`               | `{ issues: ReadonlyArray<{ path, message }> }`                 | The configuration was rejected, or a change cannot apply.                                                                                                                                                                                                     |
| `yield-config-warning`             | `{ path, message }`                                            | A value was dropped or a change ignored; the rest applies. Also sent for a `switchChain` or `openHelp` argument the widget cannot use. A configuration warning is sent once per widget.                                                                       |
| `yield-external-request-untracked` | `{ externalId, transactionId, status }`                        | The wallet holds a request that Yield refused to register, with the HTTP `status` (409 or 412). Replaces `onExternalRequestUntracked`.                                                                                                                        |
| `yield-error`                      | `{ message }`                                                  | The widget failed, could not start its wallets (once for each failed start), or does not render (a second widget on the page).                                                                                                                                |

`properties` is always an object. Narrow `detail.event` or `detail.page`
to use the corresponding properties, for example `detail.properties.address`
when `detail.event === "Connected wallet"`. Listen before the element is defined, or
before you append it, to catch the first events.

## Methods

| Method                                             | Replaces                       | Notes                                                                                                                                    |
| -------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `update(patch: YieldWidgetUpdate)`                 | `rerender(props)`              | Patches live fields. To change settings captured at mount or wallet startup, replace the element.                                        |
| `switchChain(chainId: number)`                     | `chainModal`'s `onSwitchChain` | Switches the connected wallet to one of `yield-chain-state`'s `chainIds`. Any other chain is a `yield-config-warning`.                   |
| `openHelp(type: "getInTouch" \| "whatIsStakeKit")` | `HelpModal`                    | Opens the help dialog inside the widget and dispatches `yield-track` `"Help modal opened"`. Any other value is a `yield-config-warning`. |

`switchChain` and `openHelp` run after configuration writes queued before them.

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

`dashboard.overview.summary.excludes_confidential` is replaced by
`portfolio.summary.left_out` and the `portfolio.summary.left_out_*` keys. These
keys are gone, and nothing reads them:

- `dashboard.details.tabs.overview` and `dashboard.details.tabs.rewards`
- `dashboard.earn_details.instant`
- `details.rewards.usd_per_year`
- `details.lockup_period_one` and `_other`
- `details.native_staking.unstake_time_*` and `details.restake.unstake_time_*`
- `details.vault.withdrawn_time_immediately`, `_one` and `_other`, and the same
  keys under `details.lend`
- `details.restake.withdrawn_not_available_without_receipt`
- `help_modals.network_not_supported.switch_network`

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

### Host wallet contract

- `currentChain` and `supportedChainIds` accept any chain ID; see **Host wallet
  chains** under [Configuration](#configuration).
  `SKExternalProviders.supportedChainIds` is now a `ReadonlyArray<number>`; copy
  it before changing it or passing it on as a mutable array.
- `txMeta.providersDetails` lists who runs the action, as in 0.0.x: the
  validators, or the yield's own provider when it has none. A validator whose
  name is missing or blank has its address as `name`.
- Right before each request, the widget compares your wallet's `currentAddress`,
  `currentChain` and `supportedChainIds` with the account and network the
  request is for, and asks nothing when they differ. Once your `switchChain`
  resolves, the widget uses the new chain until you report another account, or
  another `currentChain` than before; publish the new `currentChain` too.
- The widget has one open request per transaction at a time. While
  `sendTransaction` is unanswered, a user who leaves and comes back waits for
  that call. It is called again only when they retry a transaction that was
  declined, refused or dropped.
- `getTransactionStatus(externalId)` is new and optional on `SKWallet`. With
  it, `sendTransaction` may resolve to `{ type: "pending", externalId }` when
  `txMeta.externalRequest` is `true`; see
  [External Transaction Requests](../../README.md#external-transaction-requests).
  If your code switches exhaustively over `SKTransactionResult`, handle the
  `pending` member.
- `SKBorrowTxMeta.txType` gains `"UNWRAP"` and `"unknown"`, a type the Borrow
  API added after your widget version. Sign an `"unknown"` transaction like any
  other.

## Hosts

These snippets come from the example hosts in the widget repository, which
the widget's checks build against the packed package and load in a browser.
The Vue snippet was type-checked with `vue-tsc` and built against the same
package. Each example connects a read-only demo wallet through
`externalProviders`, drives `switchChain` from a network picker beside the
widget, and opens help from a `footer` button. Leave out what you do not
need.

### React 19

React 19 sets a defined custom element's props as properties and attaches
`on<event-name>` props as event listeners. Import `/define` before the first
render. Replace any local JSX declaration with the type-only `/react` import.
Pass either `config` or individual fields, not both. Keep the configuration
object stable between changes:

```tsx
// Defines <yield-widget> on import, before React renders it, so React sets
// the Host Configuration as properties.
import "@stakekit/widget/define";
import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetElement,
  type YieldWidgetEventMap,
} from "@stakekit/widget";
import type {} from "@stakekit/widget/react";
import { useMemo, useRef, useState } from "react";

import { demoWallet } from "./demo-wallet.ts";

type ChainState = YieldWidgetEventMap["yield-chain-state"]["detail"];

export const App = () => {
  const widget = useRef<YieldWidgetElement>(null);
  const [walletChain, setWalletChain] = useState<SupportedSKChainIds>(
    EvmChainIds.Ethereum
  );
  const [chainState, setChainState] = useState<ChainState | null>(null);
  // The host wallet follows the chain the widget switches it to.
  const config = useMemo(
    () =>
      ({
        apiKey: import.meta.env.VITE_API_KEY ?? "",
        layout: "dashboard",
        appearance: { colorScheme: "dark" },
        externalProviders: demoWallet(walletChain, setWalletChain),
      }) as const,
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
      <yield-widget
        ref={widget}
        config={config}
        onyield-chain-state={(event) => setChainState(event.detail)}
        onyield-track={(event) => console.log("track", event.detail)}
        onyield-page-view={(event) => console.log("page view", event.detail)}
      >
        <button
          slot="footer"
          type="button"
          onClick={() => widget.current?.openHelp("getInTouch")}
        >
          Contact support
        </button>
      </yield-widget>
    </main>
  );
};
```

React 18 passes JSX props to a custom element as attributes and does not
attach `on<event>` props: on React 18, set object and function fields and
add listeners through a ref, as in [plain HTML](#plain-html).

### Next.js

Render the widget on the client only, so the server never loads it:

```tsx
"use client";

import dynamic from "next/dynamic";

// The widget renders in the browser only: no server rendering. Loading its
// module defines <yield-widget>.
export const Widget = dynamic(
  () => import("./widget.tsx").then((module) => module.Widget),
  { ssr: false }
);
```

`widget.tsx` is the [React 19](#react-19) component above, with
`"use client";` as its first line and `process.env.NEXT_PUBLIC_API_KEY` for
the API key. Keep both the `/define` and `/react` imports.

### Angular

Add `CUSTOM_ELEMENTS_SCHEMA` to the component that renders the element, and
import `/define` in `main.ts`:

```ts
// Defines <yield-widget> on import, before Angular renders it.
import "@stakekit/widget/define";
import { bootstrapApplication } from "@angular/platform-browser";

import { App } from "./app";

bootstrapApplication(App).catch((error: unknown) => {
  console.error(error);
});
```

```ts
import {
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  signal,
} from "@angular/core";
import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
  type YieldWidgetEventMap,
} from "@stakekit/widget";

import { demoWallet } from "./demo-wallet";

// Replaced at build time from `VITE_API_KEY` by `ng build --define`.
declare const SK_API_KEY: string;

type ChainState = YieldWidgetEventMap["yield-chain-state"]["detail"];

@Component({
  selector: "app-root",
  // <yield-widget> is a custom element: Angular binds its properties and
  // events as it does a native element's.
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <label>
      Wallet network
      <select (change)="selectNetwork(widget, $event)">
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
      #widget
      [config]="config()"
      (yield-chain-state)="onChainState($event)"
      (yield-track)="log('track', $event)"
      (yield-page-view)="log('page view', $event)"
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
  // The host wallet follows the chain the widget switches it to.
  private readonly walletChain = signal<SupportedSKChainIds>(
    EvmChainIds.Ethereum
  );
  readonly config = computed<YieldWidgetConfiguration>(() => ({
    apiKey: SK_API_KEY,
    layout: "dashboard",
    appearance: { colorScheme: "dark" },
    externalProviders: demoWallet(this.walletChain(), (chainId) =>
      this.walletChain.set(chainId)
    ),
  }));
  readonly chainState = signal<ChainState | null>(null);

  selectNetwork(widget: YieldWidgetElement, event: Event) {
    if (event.target instanceof HTMLSelectElement) {
      widget.switchChain(Number(event.target.value));
    }
  }

  onChainState(event: Event) {
    this.chainState.set(
      (event as YieldWidgetEventMap["yield-chain-state"]).detail
    );
  }

  log(label: string, event: Event) {
    console.log(label, (event as CustomEvent).detail);
  }
}
```

### Vue

Tell Vue's template compiler that `yield-widget` is a custom element, in
`vite.config.ts`:

```ts
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: {
          // <yield-widget> is a custom element, not a Vue component.
          isCustomElement: (tag) => tag === "yield-widget",
        },
      },
    }),
  ],
});
```

Vue sets a bound value as a property when the defined element has one, and
attaches `@yield-*` listeners to the events:

```vue
<script setup lang="ts">
// Defines <yield-widget> on import, before Vue renders it, so Vue sets the
// Host Configuration as properties.
import "@stakekit/widget/define";
import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetElement,
  type YieldWidgetEventMap,
} from "@stakekit/widget";
import { computed, ref, useTemplateRef } from "vue";

import { demoWallet } from "./demo-wallet.ts";

type ChainState = YieldWidgetEventMap["yield-chain-state"]["detail"];

const apiKey = import.meta.env.VITE_API_KEY ?? "";
const widget = useTemplateRef<YieldWidgetElement>("widget");
const walletChain = ref<SupportedSKChainIds>(EvmChainIds.Ethereum);
const chainState = ref<ChainState | null>(null);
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
const log = (label: string, event: CustomEvent) => {
  console.log(label, event.detail);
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
    <yield-widget
      ref="widget"
      :apiKey="apiKey"
      layout="dashboard"
      :appearance="{ colorScheme: 'dark' }"
      :externalProviders="wallet"
      @yield-chain-state="chainState = $event.detail"
      @yield-track="log('track', $event)"
      @yield-page-view="log('page view', $event)"
    >
      <button
        slot="footer"
        type="button"
        @click="widget?.openHelp('getInTouch')"
      >
        Contact support
      </button>
    </yield-widget>
  </main>
</template>
```

To type `<yield-widget>` in templates (checked by `vue-tsc`), add this file to
your app:

```ts
// Types `<yield-widget>` in Vue templates: its Host Configuration as
// properties and its events as `@yield-*` listeners. The widget ships no Vue
// types; copy this file into your app.
import type {
  YieldWidgetConfiguration,
  YieldWidgetElement,
  YieldWidgetEventMap,
} from "@stakekit/widget";
import type { EmitFn, HTMLAttributes, PublicProps } from "vue";

declare module "vue" {
  interface GlobalComponents {
    "yield-widget": new () => YieldWidgetElement & {
      $props: HTMLAttributes &
        PublicProps &
        (YieldWidgetConfiguration | { config: YieldWidgetConfiguration });
      $emit: EmitFn<{
        [Type in keyof YieldWidgetEventMap]: (
          event: YieldWidgetEventMap[Type]
        ) => void;
      }>;
    };
  }
}
```

### Plain HTML

With a bundler, write the markup and set the rest from a module:

```html
<main>
  <label>
    Wallet network
    <select id="wallet-network"></select>
  </label>
  <yield-widget>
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
  widget.update({ externalProviders: demoWallet(chainId, connectWallet) });
};

widget.config = {
  apiKey: import.meta.env.VITE_API_KEY ?? "",
  layout: "dashboard",
  appearance: { colorScheme: "dark" },
  externalProviders: demoWallet(EvmChainIds.Ethereum, connectWallet),
};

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

The widget does not render on the server. HTML you write yourself can hold a
`<yield-widget>` tag with its kebab-case attributes, such as `api-key`; it
renders in the browser once the definition loads. Load the definition on the
client only.

React is different: it sets no properties on a custom element while it hydrates
server-rendered HTML, and the attributes it writes on the server (`apiKey`, not
`api-key`) are not the widget's. The widget then receives no configuration,
shows its unavailable notice and dispatches `yield-config-error` saying the API
key was not received. Either:

- render the component on the client only, as the [Next.js](#nextjs) example
  does with `next/dynamic` and `ssr: false`; or
- also assign `config` through a ref in an effect, and load the definition
  after it, so the widget starts with its configuration:

  ```tsx
  useEffect(() => {
    if (widget.current) widget.current.config = config;
    void import("@stakekit/widget/define");
  }, [config]);

  return <yield-widget ref={widget} config={config} />;
  ```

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
`localStorage.setItem("sk-widget@1//tosAccepted", "true")`. When the browser
can't store the answer, it counts until the page reloads.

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
  wallet storage; 0.0.x deleted every IndexedDB database of your origin. It
  always ends the connection in the widget, even when the wallet can't be
  reached, and no later page load connects a wallet until the user connects one
  again. Ledger Live, Safe and `externalProviders` wallets still connect by
  themselves.
- **One wallet at a time.** Connecting a wallet replaces the connected one, and
  a reload restores only the one used last.
- **Start.** The widget waits five seconds at most for a wallet to reconnect.
  One that answers later still connects, unless the user has chosen another.
  With `?network=` or `?yieldId=`, the widget shows the wallet's current network
  until the wallet switches. If the wallets can't start, the notice offers **Try
  again**, and the widget tries by itself when maintenance ends.
- **Unsupported networks.** A wallet on a network your project doesn't enable
  stays connected, with **Switch network** as the way back.
- **Transactions.** Before a continued or later step, the widget reads the
  action again and doesn't ask for a step already sent elsewhere. If it can't
  tell whether a transaction was sent, it says so, and **Try again** checks
  first. Once something was sent, every way out leads to the page the user
  started from, not to Review. A confidential vault's approval or wrap is the
  exception: Back returns to Review, which resumes it.
- **Review.** Confirming a Review whose transaction has expired prepares it
  again, which can create a second action through the API; the first is never
  sent. If what the user saw has changed, they confirm once more. A 403 to
  creating a Yield action offers no retry.
- **Activity.** Only actions paid to the connected wallet can be continued. The
  details of any other show its receiver in full.
- **Borrow.** The health factor, LTV and max LTV are the API's, read again every
  minute while on screen. If one lending provider can't be read, positions at
  the others stay usable, and forms say when their figures are from an earlier
  read.
- **Manage.** It lists every position the wallet holds, also in yields you
  removed from your project, and says what it couldn't check.
- **Confidential balances.** Revealed amounts are forgotten when the wallet's
  account changes and when the widget is removed.
- **Blocked storage.** Where the page can't use storage, such as a sandboxed
  iframe without `allow-same-origin`, the widget starts and keeps its state in
  memory until the page reloads.
- **Page views** (`yield-page-view`):
  - each page view is reported once; 0.0.x reported every view after the
    first twice in a row;
  - the dashboard layout's Earn page reports `"Earn"`, and its position page
    reports `"Position details"`; 0.0.x reported neither.
