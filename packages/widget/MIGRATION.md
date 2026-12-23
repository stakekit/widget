# Migrating to `@stakekit/widget` 1.0

In 1.0, `<yield-widget>` replaces both the React component and the browser
renderer. Start with the API you use today:

- [React: replace `SKApp`](#react-replace-skapp)
- [Bundle: replace `renderSKWidget`](#bundle-replace-renderskwidget)

Install `@stakekit/widget@^1` and remove `import "@stakekit/widget/style.css"`.
The element loads its own styles. Mount only one widget per document. For
TypeScript, `moduleResolution` must be `bundler`, `node16` or `nodenext`: the
older `node` setting can't resolve the package.

## React: replace `SKApp`

**0.0.x**

```tsx
import "@stakekit/widget/style.css";
import { SKApp } from "@stakekit/widget";

export function Staking() {
  return <SKApp apiKey="your-api-key" appearance={{ colorScheme: "dark" }} />;
}
```

**1.0 with React 19**

```tsx
import "@stakekit/widget/define";
import type { YieldWidgetConfiguration } from "@stakekit/widget";
import type {} from "@stakekit/widget/react";

const config = {
  apiKey: "your-api-key",
  appearance: { colorScheme: "dark" },
} satisfies YieldWidgetConfiguration;

export function Staking() {
  return <yield-widget config={config} />;
}
```

Import `/define` on the client **before rendering** so React assigns `config`
as a property. `/react` supplies JSX types only. Remove any local declaration
for the tag. The widget itself no longer requires React.

Pass either `config` or individual props, not both. If settings depend on React
state, memoize `config` so unrelated renders don't reapply it. For methods like
`openHelp`, use a ref typed as `YieldWidgetElement` from `@stakekit/widget`.

- **React 18:** assign `config` and attach native event listeners through a ref
  instead of passing objects and handlers in JSX.
- **Next.js and SSR:** React doesn't set element properties during hydration.
  Render the widget client-only with `next/dynamic` and `ssr: false`, or assign
  `config` through a ref before importing `/define` in an effect. See
  [React and Next.js](https://github.com/stakekit/widget/blob/main/docs/configuration.md#react-and-nextjs).

## Bundle: replace `renderSKWidget`

**0.0.x**

```ts
import "@stakekit/widget/style.css";
import { renderSKWidget } from "@stakekit/widget/bundle";

const widget = renderSKWidget({
  container: document.querySelector("#stakekit-widget")!,
  apiKey: "your-api-key",
});

// On a language change:
widget.rerender({ apiKey: "your-api-key", language: "fr" });
// On teardown:
widget.unmount();
```

**1.0**

```ts
import "@stakekit/widget/define";

const container = document.querySelector("#stakekit-widget")!;
const widget = document.createElement("yield-widget");
widget.config = { apiKey: "your-api-key" };
container.append(widget);

// On a language change:
widget.update({ language: "fr" });
// On teardown:
widget.remove();
```

Import types and constants from `@stakekit/widget`, not `/bundle`. The root
import alone doesn't register the element. Deploy all chunks your bundler emits.

**Without a bundler**, load `dist/yield-widget.js` with `type="module"` as in
[the CDN example](https://github.com/stakekit/widget/blob/main/README.md#choose-an-entry-point).
If you self-host, copy `yield-widget.js`, `chunks/` and `assets/` from the same
`dist` and keep their relative paths. Some files load only when a page opens.

## Configuration and live updates

Replace `SKAppProps` or `BundledSKWidgetProps` with `YieldWidgetConfiguration`.
Use `layout: "dashboard"` instead of `dashboardVariant`. For Borrow, also set
`borrowEnabled: true` and keep the dashboard's default category grouping.

- **Replace all settings:** assign `widget.config` instead of calling
  `rerender(props)`. Include `apiKey` and every setting you want to keep.
- **Change a live setting:** call `widget.update(patch)` or assign a property.
  Nested objects such as `appearance` are replaced, not merged.
- **Change a fixed setting:** replace the element (change its `key` in React).
  Set API options, `borrowEnabled`, wallet setup and whether you supply
  `externalProviders` before mounting. See
  [which changes take effect](https://github.com/stakekit/widget/blob/main/docs/configuration.md#which-changes-take-effect).
- **Remove old options:** the widget ignores `theme`, `dashboardVariant`,
  `tracking`, `onMountAnimationComplete`, `portalContainer` and `chainModal`
  without a warning. Search your code for each name.

Ledger Live mode is gone: the `embed` and `accountId` URL parameters have no
effect. A host inside Ledger Live connects its wallet through a
[raw external provider](https://github.com/stakekit/widget/blob/main/docs/external-providers.md).
**Done** no longer opens `ledgerlive://earn`: listen for `yield-done` and
[leave the page yourself](https://github.com/stakekit/widget/blob/main/docs/configuration.md#leaving-the-page-yourself).
The `Add ledger account clicked` tracking event and
`rawArguments.ledgerWalletApiCompatible` have no replacement.

## Styling and host content

Remove `portalContainer`. The widget renders its dialogs and menus inside a
shadow root. Page CSS can no longer target internal classes or `[data-rk]`
selectors. Replace `[data-rk="widget-container"]` with `yield-widget::part(frame)`
for the outer frame. If you embed the widget in a modal, check that it doesn't
block [wallet dialogs](https://github.com/stakekit/widget/blob/main/docs/external-providers.md#wallet-dialogs).

If your page has a Content Security Policy, the widget itself needs no
permission for inline styles. The wallet dialogs do: allow `'unsafe-inline'` in
`style-src-elem`, and in `style-src-attr` for AppKit's SVGs.

If you already use `appearance`, keep it. Otherwise replace `theme`, `SKTheme`
and `darkTheme` or `lightTheme` with `appearance` (`SKAppearance`). Set
`colorScheme` to `"dark"` or `"light"` and put custom colors under
`colors.dark` or `colors.light`. For example, `theme.color.primaryButtonBackground`
becomes `appearance.colors.dark.accent` for a dark theme. See the
[styling example](https://github.com/stakekit/widget/blob/main/docs/configuration.md#styling).

These are the values 0.0.x carried over from `theme`. Where several map to one
setting, use the first one you customized. Any other `theme` value has no
replacement.

| `theme.color` value                                                                                                                                      | Color in `appearance` |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `background`, `primary`, `modalBodyBackground`, `secondaryButtonBackground`                                                                              | `background`          |
| `backgroundMuted`, `stakeSectionBackground`, `tokenSelectBackground`, `summaryItemBackground`, `dashboardDetailsSectionBackground`, `skeletonLoaderBase` | `surface`             |
| `tokenSelectHoverBackground`, `skeletonLoaderHighlight`                                                                                                  | `surfaceHover`        |
| `dropdownBackground`                                                                                                                                     | `surfaceRaised`       |
| `tabBorder`                                                                                                                                              | `border`              |
| `tokenSelectBorder`                                                                                                                                      | `borderStrong`        |
| `text`, `tokenSelect`, `secondaryButtonColor`, `smallButtonColor`                                                                                        | `text`                |
| `textMuted`                                                                                                                                              | `textMuted`           |
| `primaryButtonBackground`, `accent`                                                                                                                      | `accent`              |
| `primaryButtonColor`                                                                                                                                     | `onAccent`            |
| `smallLightButtonBackground`                                                                                                                             | `accentSoft`          |
| `smallLightButtonColor`                                                                                                                                  | `accentText`          |
| `statusSuccess`, `positionsRewardRate`, `positionsClaimRewardsBackground`, `selectValidatorMultiSelectedBackground`                                      | `success`             |
| `statusWarning`, `positionsPendingBackground`                                                                                                            | `warning`             |
| `warningBoxBackground`                                                                                                                                   | `warningSoft`         |
| `textDanger`, `errorBoxBackground`, `positionsActionRequiredBackground`                                                                                  | `danger`              |
| `modalOverlayBackground`                                                                                                                                 | `scrim`               |

| Other `theme` value                                          | `appearance` setting |
| ------------------------------------------------------------ | -------------------- |
| `font.body`                                                  | `font.sans`          |
| `fontWeight.normal`                                          | `fontWeight.regular` |
| `fontWeight.medium`, `fontWeight.semibold`                   | The same names       |
| `borderRadius.baseContract.primaryButton`, `secondaryButton` | `radius.control`     |
| `borderRadius.baseContract.xl`                               | `radius.card`        |
| `borderRadius.baseContract["2xl"]`                           | `radius.overlay`     |
| `borderRadius.baseContract.widgetBorderRadius`               | `radius.shell`       |
| `space.buttonMinHeight`                                      | `controlHeight.lg`   |

Beyond styling, replace these:

- Give former `SKApp` children `slot="footer"` to show them below the frame.
- Replace `HelpModal` with your own button calling `widget.openHelp("getInTouch")`
  or `widget.openHelp("whatIsStakeKit")`.
- For Zerion, replace `chainModal` with a child using `slot="chain-picker"`.
  Read `yield-chain-state` and call `widget.switchChain(chainId)`.

## Events and tracking

Replace callback props with DOM events. Attach listeners before appending the
widget to catch startup events. In React 19, use JSX props such as
`onyield-track={({ detail }) => console.log(detail.event)}`.

| 0.0.x callback                                  | 1.0 event                          | `event.detail`                          |
| ----------------------------------------------- | ---------------------------------- | --------------------------------------- |
| `tracking.trackEvent`                           | `yield-track`                      | `{ event, properties }`                 |
| `tracking.trackPageView`                        | `yield-page-view`                  | `{ page, properties }`                  |
| `onMountAnimationComplete`                      | `yield-mount-animation-complete`   | `null`                                  |
| `onExternalRequestUntracked` on your `SKWallet` | `yield-external-request-untracked` | `{ externalId, transactionId, status }` |

Use `YieldWidgetEventMap` instead of `SKTrackingConfig`. Listen for
`yield-config-error` and `yield-config-warning` to catch invalid or ignored
settings, and `yield-error` for widget failures.

`SKTrackEvent` no longer includes `"Yield selected"`, `"Transaction not
confirmed"`, `"Validator imported"`, `"Import validator modal opened"`,
`"system/initYield"` or `"system/initToken"`. The widget doesn't send them:
remove their handlers. See
[events, methods and slots](https://github.com/stakekit/widget/blob/main/docs/configuration.md#events-methods-and-slots).

The Dashboard reports two page views that 0.0.x left out: `"Earn"` for its Earn
page and `"Position details"` for a yield position. Each page view is reported
once; 0.0.x reported every view after the first twice.

## Host wallets

If you supply `externalProviders`, update your wallet callbacks. A bare string
is no longer a valid result. Wrap successful results as follows:

| Callback          | 0.0.x              | 1.0                                     |
| ----------------- | ------------------ | --------------------------------------- |
| `sendTransaction` | `return txHash`    | `return { type: "success", txHash }`    |
| `signMessage`     | `return signature` | `return { type: "success", signature }` |

Return `{ type: "cancelled" }` for a decline and `{ type: "error", error }`
for a failure. If the wallet already broadcast the transaction, include `txHash`
even on an error so the widget can follow it instead of asking for a new send.

A bare string from any of these callbacks reports `yield-config-error`. From
`signMessage` it also fails the call. From `sendTransaction` or
`sendBorrowTransaction` the widget still follows it as the hash. Any other send
result the widget can't read has an unknown outcome: the user can't retry, as
the transaction may have been sent.

`getTransactionStatus` and the `pending` result work as in 0.0.x. The widget
no longer calls `onExternalRequestUntracked`; listen for the
`yield-external-request-untracked` event instead. Replace the
`SKUntrackedExternalRequest` type with
`YieldWidgetEventMap["yield-external-request-untracked"]["detail"]`.

If you switch exhaustively over these types, handle their new members:

| Type                                    | New members             |
| --------------------------------------- | ----------------------- |
| `SKActionType`, `ActionMeta.actionType` | `"WRAP"`, `"UNWRAP"`    |
| `ActionMeta.actionType`                 | `"unknown"`             |
| `SKBorrowTxMeta.txType`                 | `"UNWRAP"`, `"unknown"` |

`"unknown"` is a type the API added after this widget version. Sign what `tx`
contains and don't reject it for its label.

To disconnect, keep `externalProviders` and set `currentAddress: ""`. To change
accounts or networks, pass a new wallet snapshot without remounting. Check your
adapter against the [host wallet guide](https://github.com/stakekit/widget/blob/main/docs/external-providers.md).

## Custom translations

Keep the `customTranslations` object and rich-text tags. If you override
`dashboard.*`, move those keys to the feature that displays them. The old keys
are ignored. Move plural forms with their key.

| 0.0.x prefix                                 | 1.0 prefix                        |
| -------------------------------------------- | --------------------------------- |
| `dashboard.details.tabs.*`                   | `tabs.*`                          |
| `dashboard.details.positions_sections.*`     | `positions.sections.*`            |
| `dashboard.details.my_positions`             | `positions.my_positions`          |
| `dashboard.details.positions_active`         | `positions.active`                |
| `dashboard.details.positions_connect_wallet` | `positions.connect_wallet_prompt` |
| `dashboard.details.positions_partial_error`  | `positions.partial_error`         |
| `dashboard.details.activity_connect_wallet`  | `activity.connect_wallet`         |
| `dashboard.overview.*`                       | `portfolio.*`                     |
| `dashboard.borrow.*`                         | `borrow.*`                        |
| `dashboard.earn_details.*`                   | `earn_details.*`                  |
| `dashboard.position_details.*`               | `position_details.*`              |
| `dashboard.split_view.*`                     | `split_view.*`                    |

These keys changed in other ways:

| 0.0.x key                                                                                    | In 1.0                                                                                                                          |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dashboard.overview.summary.excludes_confidential`                                           | Replaced by `portfolio.summary.left_out` and its `left_out_*` parts, which name each thing the total leaves out.                |
| `positions.via_one`, `positions.via_other`                                                   | `positions.via` for one provider; `positions.via_more_one` and `positions.via_more_other`, where `{{count}}` counts the others. |
| `earn_after_warmup_one` and `_other` in `details.native_staking`, `vault`, `lend`, `restake` | One `earn_after_warmup` key, with `{{duration}}` ("3 days") instead of `{{count}}`.                                             |
| `unstake_time_*` and `withdrawn_time_immediately`, `_one`, `_other` in those same groups     | Removed. The yield's facts show its redemption time: `earn_details.cooldown` and `earn_details.no_cooldown`.                    |
| `dashboard.earn_details.cooldown_days_one`, `_other` and `dashboard.earn_details.instant`    | Removed, for the same reason.                                                                                                   |
| `activity.external.banner_title_*`, `banner_pending_*` and `banner_ready_*`                  | Use `{{count}}` instead of `{{formatted}}`.                                                                                     |
| `dashboard.details.tabs.overview` and `dashboard.details.tabs.rewards`                       | Removed.                                                                                                                        |
| `details.lockup_period_one`, `_other` and `details.rewards.usd_per_year`                     | Removed.                                                                                                                        |
| `details.restake.withdrawn_not_available_without_receipt`                                    | Removed.                                                                                                                        |
| `complete.continue_ledger`                                                                   | Removed. Use `complete.continue`, and `activity.complete.continue` for actions continued from Activity.                         |
| `init.ledger_add_account`, `chain_modal.disabled_chain_info`                                 | Removed. A raw external provider's account buttons use `init.connect_wallet`.                                                   |
| `wallet_modal.other_accounts`                                                                | Removed.                                                                                                                        |
| `help_modals.network_not_supported.switch_network`                                           | Removed.                                                                                                                        |

Check any remaining overrides and interpolation variables against the
[English strings](https://github.com/stakekit/widget/blob/main/packages/widget/src/services/translation/English/translations.json)
or [French strings](https://github.com/stakekit/widget/blob/main/packages/widget/src/services/translation/French/translations.json).

## Behavior your users may notice

- **Wallet connections:** the widget now stores them under its own keys. Users
  of the widget's own picker connect their wallet once more. Some wallets, such
  as a browser extension that still allows your site, may reconnect by
  themselves.
- **Open wallet requests:** a transaction counts as sent from the moment the
  wallet is asked for it. The button then reads **Leave**, not **Cancel**, and
  leads to the page the user started from. `"Action steps cancelled"` doesn't
  fire for it. The approvals and conversions the widget builds for confidential
  vaults are the exception: leaving returns to Review and fires the event.
- **WalletConnect beside your own AppKit:** if your page's AppKit loaded first,
  the picker shows a link to copy into the wallet instead of a QR code.
- **Adding to a position:** the widget offers only the tokens the yield takes.
  Adding to a Lido position uses ETH, not stETH.
- **Scrolling:** wheel and touch gestures that scroll the widget no longer
  bubble to listeners on your page. A wheel over a list too short to scroll
  scrolls the page.
