# Migrating to `@stakekit/widget` 1.0

Version 1.0 replaces `SKApp` and `renderSKWidget` with the `<yield-widget>`
custom element. This guide covers the upgrade from `0.0.x` (last release:
`0.0.302`). The [configuration guide](https://github.com/stakekit/widget/blob/main/docs/configuration.md)
and [host wallet guide](https://github.com/stakekit/widget/blob/main/docs/external-providers.md)
describe the current integration contract.

## Upgrade checklist

1. Install `@stakekit/widget@^1`. Remove imports of `/bundle` and `/style.css`.
   Import `@stakekit/widget/define` on the client before rendering. For a CDN
   or self-hosted build, load `dist/yield-widget.js` as a module. When
   self-hosting, deploy it with the `chunks/` and `assets/` folders from the
   same `dist`, **keeping their layout**. Supported browsers are Safari 17,
   Chrome 114, Firefox 125 and later.
2. [Replace the old API](#what-was-removed-or-changed) and check the
   [setup for your framework](#hosts). Mount one widget per document.
3. [Migrate configuration](#configuration), [styles](#from-theme-to-appearance)
   and [translations](#renamed-translation-keys). Check your analytics against
   [the new events](#tracking).
4. If your app connects a wallet, [update the adapter](#wallet-adapter-results).
   Prepare users for [changes to saved sessions and transactions](#changes-your-users-will-notice).

## What was removed or changed

| 0.0.x                                                                               | 1.0                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<SKApp {...props} />`                                                              | `<yield-widget>`, with each prop as an element property of the same name. See [Hosts](#hosts).                                                                                                                                     |
| `renderSKWidget({ container, ...props })`                                           | Create a `yield-widget` element, set its properties and append it where `container` was.                                                                                                                                           |
| `rerender(props)`                                                                   | Set the changed properties on the element. Synchronous writes are checked together in a microtask.                                                                                                                                 |
| `unmount()`                                                                         | Remove the element. Reinserting it after teardown starts a fresh widget; moving it synchronously within the document keeps its state.                                                                                              |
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
| `[data-rk="widget-container"]` selectors                                            | `yield-widget::part(frame)`. See [Styling](https://github.com/stakekit/widget/blob/main/docs/configuration.md#styling).                                                                                                            |
| Every other `[data-rk=…]` selector, and selectors on the widget's generated classes | Delete them. Page CSS does not reach inside the shadow root. Several of them already matched nothing in 0.0.x.                                                                                                                     |
| `customTranslations` under `dashboard.*`                                            | The renamed keys in [Renamed translation keys](#renamed-translation-keys). The old keys no longer apply.                                                                                                                           |
| `sendTransaction` resolving to a hash string                                        | `{ type: "success", txHash }`. See [Wallet adapter results](#wallet-adapter-results).                                                                                                                                              |
| `signMessage` resolving to a signature string                                       | `{ type: "success", signature }`.                                                                                                                                                                                                  |
| `SKTrackEvent` values never sent                                                    | Removed from the type: `"Yield selected"`, `"Import validator modal opened"`, `"Transaction not confirmed"`, `"Validator imported"`, `"system/initYield"`, `"system/initToken"`.                                                   |
| A rejected configuration was only logged                                            | Still logged, and also reported as `yield-config-error` with its issues. A value the widget drops or a change it ignores is a `yield-config-warning`. A widget failure is `yield-error`.                                           |
| Remounting to change a mount-time field                                             | Replace the element. The element reports the ignored change as `yield-config-warning`.                                                                                                                                             |
| A second widget on the page was allowed at your own risk                            | Refused: it shows a notice and dispatches `yield-error`. Remove the first element before connecting a second one.                                                                                                                  |
| `SKExternalProviders`, `SKWallet`, `SKTransactionResult`, `SKTxMeta`                | The same, with wider chain IDs and new optional members, as is `SKBorrowTxMeta`. See [Host wallet contract](#host-wallet-contract).                                                                                                |
| IRISnet's Cosmos chain ID `irishub-1`                                               | `irishub-2`, if your wallet integration uses the chain ID. The Yield network name stays `irisnet`.                                                                                                                                 |
| React 19 peer dependency                                                            | None.                                                                                                                                                                                                                              |

Removed properties set on the element (such as `theme` and `tracking`) are
ignored without a warning. Search for each old name, including CSS selectors
on dialogs, tabs and buttons. Use `yield-widget::part(frame)` for the outer
canvas only. For internal styling use `appearance`.

## Configuration

Replace full `rerender(props)` calls with `widget.config = config` and use
`widget.update(patch)` for live changes. The former replaces every requested
field, even values set through attributes. The latter replaces only named
fields, not individual keys inside them.

```ts
import "@stakekit/widget/define";
import type { YieldWidgetConfiguration } from "@stakekit/widget";

const widget = document.createElement("yield-widget");
widget.config = {
  apiKey: "your-api-key",
  layout: "dashboard",
  borrowEnabled: true,
} satisfies YieldWidgetConfiguration;
document.body.append(widget);
widget.update({ language: "fr" });
```

- Borrow requires `layout: "dashboard"` and `yieldGrouping: "category"`
  (the dashboard default). With an external wallet, implement `SKBorrowWallet`.
  Neither `institutionalWallets: true` nor `variant: "finery"` accepts an
  external provider. Required wallet methods are checked during configuration.
- Supply API settings, `borrowEnabled`, wallet setup (including `walletPolicy`)
  and the presence of `externalProviders` before mounting. Replace the element
  to change them. For a disconnected host wallet keep `externalProviders` and
  set `currentAddress: ""`.
- Handle `yield-config-error` and `yield-config-warning`. A rejected update
  leaves the last valid settings in effect but remains in the requested
  configuration. Correct or undo the offending fields: the next valid write
  applies all pending values. A patch invalid on its own is reported and
  discarded, and the other writes made with it apply.
  Some errors affect only a field, such as adding or removing a host wallet.
- A changed `layout` waits until the user leaves a running transaction or
  its result. Other independent updates still take effect.
- Update Ledger Live links to use `embed=true` or `embed=1`. Other values,
  including `embed=false`, no longer turn on Ledger Live mode.
- If you provide a chain picker, allow repeated `yield-chain-state` events.
  Links with `network` or `yieldId` may report the previous chain first,
  then the requested one after the switch.

See [properties, attributes and URL parameters](https://github.com/stakekit/widget/blob/main/docs/configuration.md#properties-and-attributes)
for the complete settings and when they apply.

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

Setting `accent` alone also adjusts `accentHover`, `onAccent`, `accentSoft`,
`accentText` and `focusRing`; setting `success`, `warning`, `danger` or `info`
adjusts its soft tint. A font your theme named must be loaded by the page (an
`@font-face` on the page applies inside the widget).

## Renamed translation keys

`customTranslations` keeps its shape and its rich-text tags. The keys under
`dashboard.*` moved to the namespace of the part that shows them, and a few
others were renamed. 1.0 no longer reads the old ones:

| 0.0.x key                                               | 1.0 key                                 |
| ------------------------------------------------------- | --------------------------------------- |
| `dashboard.details.tabs.*`                              | `tabs.*`                                |
| `dashboard.details.positions_sections.*`                | `positions.sections.*`                  |
| `dashboard.details.my_positions`                        | `positions.my_positions`                |
| `dashboard.details.positions_active` (`_one`, `_other`) | `positions.active` (`_one`, `_other`)   |
| `dashboard.details.positions_connect_wallet`            | `positions.connect_wallet_prompt`       |
| `dashboard.details.positions_partial_error`             | `positions.partial_error`               |
| `dashboard.details.activity_connect_wallet`             | `activity.connect_wallet`               |
| `dashboard.borrow.*`                                    | `borrow.*`                              |
| `dashboard.earn_details.*`                              | `earn_details.*`                        |
| `dashboard.overview.*`                                  | `portfolio.*`                           |
| `dashboard.position_details.*`                          | `position_details.*`                    |
| `dashboard.split_view.*`                                | `split_view.*`                          |
| `positions.via_one`                                     | `positions.via`                         |
| `positions.via_other`                                   | `positions.via_more` (`_one`, `_other`) |

Plural and context forms (`_one`, `_other`, …) move with their key.

`earn_after_warmup_one` and `_other` under `details.native_staking`,
`details.vault`, `details.lend` and `details.restake` are now one key,
`earn_after_warmup`, with `{{duration}}` (such as "3 days") in place of
`{{count}}`.

Under `complete.pending_action`, `revoke`, `vote_locked`, `revote`, `rebond`,
`migrate` and `withdraw_all` keep their names but now hold a past participle,
like the other keys there: "revoked" instead of "Revoke". Update overrides
that read as a button label.

`dashboard.overview.summary.excludes_confidential` is replaced by
`portfolio.summary.left_out` and the `portfolio.summary.left_out_*` keys. These
keys are gone, and nothing reads them:

- `dashboard.details.tabs.overview` and `dashboard.details.tabs.rewards`
- `dashboard.earn_details.instant`
- `earn_details.cooldown_days_one` and `_other`
- `details.rewards.usd_per_year`
- `details.lockup_period_one` and `_other`
- `details.native_staking.unstake_time_*` and `details.restake.unstake_time_*`
- `details.vault.withdrawn_time_immediately`, `_one` and `_other`, and the same
  keys under `details.lend`
- `details.restake.withdrawn_not_available_without_receipt`
- `help_modals.network_not_supported.switch_network`

## Tracking

Register listeners before appending the widget. Narrow `detail.event` on
`yield-track` or `detail.page` on `yield-page-view` before reading the
corresponding `detail.properties`. `properties` is always an object, `{}` when
there are none; 0.0.x left the argument out. The events bubble across shadow
roots.

Expect fewer duplicate page views: each is reported once. Dashboard Earn and
position details now report `"Earn"` and `"Position details"`. Returning to
Review from transaction steps also reports `"Action steps cancelled"` for
Borrow, so counts may rise. `"Unstake clicked"` no longer carries the `amount`
of an exit from a confidential vault.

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

- Return `cancelled` for a user decline. A rejected signing promise is a
  failure, not a cancellation.
- `currentChain` and `supportedChainIds` now accept any numeric chain ID. Pass
  the actual chain, even if unsupported. The widget shows the account without
  requesting signatures there. Unsupported list entries are dropped with a
  warning. A list leaving none still applies the new wallet and reports
  `yield-config-error`. `SKExternalProviders.supportedChainIds` is now a
  `ReadonlyArray<number>`; copy it before mutating it.
- A host wallet is offered only networks whose transactions `SKTx` can carry:
  every EVM network, Solana, TON, Tron and Bittensor. In 0.0.x it was also
  offered enabled Cosmos, Cardano, NEAR, Tezos and Polkadot networks, where
  signing always failed. Their IDs in `supportedChainIds` are dropped with a
  warning.
- `txMeta.providersDetails` lists who runs the action, as in 0.0.x: the
  validators (for a redelegation, those it leaves), or the yield's own provider
  when it has none. A validator whose name is missing, blank or couldn't be
  read has its address as `name`.
- Right before each request, the widget compares your wallet's `currentAddress`,
  `currentChain` and `supportedChainIds` with the account and network the
  request is for, and asks nothing when they differ. Once your `switchChain`
  resolves, the widget uses the new chain until you report another account, or
  another `currentChain` than before; publish the new `currentChain` too.
- The widget has one open request per transaction at a time. While
  `sendTransaction` is unanswered, a user who leaves and comes back waits for
  that call. It is called again only when they retry a transaction that was
  declined, refused or dropped, or a Zama approval or conversion that reverted
  or approved too little. `txMeta.txId` stays the same for a declined one. For
  a Zama approval or conversion sent before it is new, so a wallet that
  deduplicates by it sends another.
- `getTransactionStatus(externalId)` is new and optional on `SKWallet`. With
  it, `sendTransaction` may resolve to `{ type: "pending", externalId }` when
  `txMeta.externalRequest` is `true`. Handle `pending` in exhaustive switches
  over `SKTransactionResult`. Deduplicate concurrent calls and retries by
  `txMeta.txId`; see [External Transaction Requests](https://github.com/stakekit/widget/blob/main/docs/external-providers.md#external-transaction-requests).
- `yield-external-request-untracked` is a new event. It names a request your
  wallet holds that Yield refused to track: cancel it, or pass its IDs to
  support.
- `SKActionType` gains `"WRAP"` and `"UNWRAP"`, and `SKTxMeta.actionType` can
  also be `"unknown"`, a type the Yield API added after your widget version.
  Handle all three in exhaustive switches.
- `SKBorrowTxMeta.txType` gains `"UNWRAP"` and `"unknown"`, a type the Borrow
  API added after your widget version. Handle both in exhaustive switches
  and apply your usual signing checks to the transaction payload.

## Hosts

The [example hosts](https://github.com/stakekit/widget/tree/main/packages/examples)
are built against the workspace package's `dist` and loaded in Chromium.
Separate type checks use the packed npm tarball.

- [React 19](https://github.com/stakekit/widget/tree/main/packages/examples/with-vite):
  replace local JSX declarations with `import type {} from "@stakekit/widget/react"`.
  Import `/define` before rendering. Use `config` and `onyield-track` in JSX;
  keep `config` stable between changes. On React 18 use a ref to assign
  properties and attach listeners.
- [Next.js](https://github.com/stakekit/widget/tree/main/packages/examples/with-nextjs):
  load the widget client-only with `next/dynamic` and `ssr: false`. React
  hydration doesn't set `config`; without it the element can report a missing
  API key. Alternatively, assign `config` through a ref before importing
  `/define` in an effect.
- [Angular](https://github.com/stakekit/widget/tree/main/packages/examples/with-angular):
  register the element in `main.ts`, add `CUSTOM_ELEMENTS_SCHEMA` and bind
  `[config]` and `(yield-track)`.
- [Vue](https://github.com/stakekit/widget/blob/main/docs/configuration.md#vue):
  set `isCustomElement` for `yield-widget`, bind `:config` and listen with
  `@yield-track`. The guide includes the optional template types.
- [Plain HTML](https://github.com/stakekit/widget/tree/main/packages/examples/with-html)
  and [CDN](https://github.com/stakekit/widget/tree/main/packages/examples/with-cdn):
  set properties and register listeners before loading the definition or
  appending the element. A synchronous move preserves state; removing and
  reinserting later starts a fresh instance.

If you used `portalContainer` to embed the widget in a modal, check the wallet
flow. The widget's own dialogs render inside its shadow root, but wallet SDKs
can open dialogs in the page body. A host modal can block them. Use a
non-modal container or a host-managed wallet.

## Skipping the terms dialog (`tosAccepted`)

With `variant: "utila"`, the widget asks the user to accept its terms of use
once per device and stores the answer in `localStorage` under
`sk-widget@1//tosAccepted`, as 0.0.x did. A host that has already collected
the user's acceptance can skip the dialog by setting that key to `"true"`
before the widget mounts:
`localStorage.setItem("sk-widget@1//tosAccepted", "true")`. When the browser
can't store the answer, it counts until the page reloads.

## Changes your users will notice

- **Connections.** Saved `0.0.x` wallet sessions aren't restored. Users must
  reconnect once. The widget keeps its own wagmi, WalletConnect and TON Connect
  storage apart from the host's. Connecting another wallet replaces the first;
  only the last one is restored. Disconnect prevents automatic restoration
  even if the wallet can't be reached. Ledger Live, Safe and external providers
  still supply their own connections.
- **Startup and network changes.** A wallet can reconnect after the initial
  five-second wait unless the user has chosen another. Unsupported networks
  keep the account visible. A failed start offers a retry and emits
  `yield-error`. Without browser storage, state lasts only until reload.
- **Review and Back.** An expired preview, including a Solana transaction over
  60 seconds old, requires a fresh preparation. This can create a second API
  action; the first is never sent. Changed details require confirmation again.
  Before sending, Back returns to Review. After sending or handing a request
  to the host for approval, leaving returns to the starting page, or to action
  details for a continuation. A confidential vault's approval or wrap alone
  returns to Review and resumes without sending it again.
- **Tron in Ledger Live.** In Ledger Live mode, users can make a first native
  TRX stake, vote, change their votes and claim rewards. Adding to a stake,
  unstaking, unlocking and withdrawing are not offered yet, nor are other Tron
  yields: 0.0.x sent Ledger Live wrong votes for a top-up, and the rest always
  failed. The widget says so, and links to a hidden action lead nowhere. Users
  can do these with the same account in another wallet app that supports Ledger.
- **You receive.** Review, the transaction steps and the result show "You
  receive" only when the Yield API sends the yield's share price. Deposits
  without one, such as Aave v3 without an allocator vault, no longer show the
  row, even when the receipt token is worth the same as the deposit.
- **Activity.** Only actions paid to the connected wallet can be continued.
  Exits created through the API for another receiver cannot be signed here.
- **Positions and Borrow.** Positions remain manageable when a yield is
  removed from the project. Incomplete or stale reads are flagged. Borrow
  refreshes the API's risk figures every minute while visible, adding a
  request per integration and page of markets. A paused market preserves
  the draft but won't accept new borrowing.
- **Account privacy.** Changing accounts clears unfinished amounts and
  revealed confidential balances. Removing the widget also clears revealed
  balances.
