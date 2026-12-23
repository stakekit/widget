# Configuring `<yield-widget>`

Start with the [installation example](../README.md#quick-start). The package
exports `YieldWidgetElement`, `YieldWidgetConfiguration`, `YieldWidgetUpdate`
and `YieldWidgetEventMap` from `@stakekit/widget`.

## Set and update configuration

Prefer `config` for initial settings. TypeScript can check combinations of
fields on one object that it can't check across individual assignments.

```ts
import "@stakekit/widget/define";
import type { YieldWidgetConfiguration } from "@stakekit/widget";

const widget = document.createElement("yield-widget");
widget.addEventListener("yield-config-error", ({ detail }) => {
  console.error(detail.issues);
});
widget.config = {
  apiKey: "your-api-key",
  layout: "dashboard",
  borrowEnabled: true,
} satisfies YieldWidgetConfiguration;
document.body.append(widget);

// Later, change only the language.
widget.update({ language: "fr" });
```

- Assigning `config` replaces **all** requested settings, including those
  supplied by attributes. `update(patch)` replaces only the live fields it
  names. Nested objects like `appearance` are replaced, not merged.
- Each field is also a property. Set one to `undefined` or remove its
  attribute to unset it. `null` is not an unset value.
- The element checks synchronous writes together in a microtask. Later writes
  win. This also applies to the first mount: you can append the element and
  set properties synchronously afterwards. On upgrade, existing attributes
  apply first, then a preassigned `config`, then individual properties.
- Reading `config` returns a shallow snapshot of what you requested, not
  resolved defaults or proof that every value took effect.
- Inserting a removed element again starts a new widget from everything you
  last requested, changed fixed settings included. If that request is invalid,
  it starts from the last accepted configuration instead.

### Which changes take effect?

Set these before the first valid configuration. Replace the element to change
fixed settings, even if wallet startup is still pending.

| Setting                                                                                                                                          | After mount                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apiKey`, `baseUrl`, `yieldsApiUrl`, `borrowApiUrl`, `borrowEnabled`                                                                             | Fixed. A changed property or `config` value is ignored with a warning.                                                                                                    |
| `chainIconMapping`, `disableInjectedProviderDiscovery`, `institutionalWallets`, `isSafe`, `mapWalletFn`, `tonConnectManifestUrl`, `walletPolicy` | Wallet setup is fixed. Changes warn and keep the original value.                                                                                                          |
| `variant`                                                                                                                                        | Presentation updates live. Changes to the wallet catalogue or forced institutional mode are ignored with a warning.                                                       |
| `externalProviders`                                                                                                                              | Presence is fixed. Replace an existing [host wallet snapshot](external-providers.md#account-and-chain-changes) to change account, chain or callbacks.                     |
| `layout`                                                                                                                                         | During a transaction and its result, the widget keeps the current layout. The latest accepted layout applies when the user leaves; independent fields update immediately. |

`update()` accepts live fields only. Use `config` or properties to supply
fixed settings initially. A successful settings change does not rerun
initialization or reapply a deep link. A new `layout` keeps the user's page. A
widget with `borrowEnabled` runs only in `dashboard`: it rejects an update to
`layout: "compact"`.

### Errors and warnings

- A rejected initial configuration shows an unavailable notice. A rejected
  update leaves the last valid settings in effect, except for the host wallet.
  The widget remembers the rejected request and reports `yield-config-error`
  again on each invalid batch. Once you repair the invalid field, **all**
  pending values apply. Restore any unwanted values explicitly. A patch invalid
  by itself (for example `update({ language: "de" })` in JavaScript or a patch
  containing a fixed field) is reported and discarded instead: the batch's
  other writes apply without it.
- The host wallet doesn't wait for the other settings, because the user may
  have left the account the widget still shows. A valid `externalProviders` in
  a rejected update or a discarded patch applies at once. An invalid one
  disconnects the last account, unless it names the same `currentAddress` (EVM
  addresses in any casing) and `currentChain`: then the last valid wallet stays.
- `yield-config-error` does **not** always mean the entire update was rejected.
  Adding or removing `externalProviders` restores the previous provider but
  other valid fields can apply. A wallet with no supported chain still replaces
  the previous wallet, with signing disabled. The event also reports a wallet
  callback that [returned a bare string](external-providers.md#signing-and-broadcasting).
- `yield-config-warning` reports an ignored change or a dropped value. Valid
  siblings still apply. Examples include an invalid color, an unknown chain ID
  in `supportedChainIds`, an unknown network in a raw host wallet's
  `supportedNetworks`, or invalid entries in `validatorsConfig`,
  `chainIconMapping`, `preferredTokenYieldsPerNetwork` or `yieldProviderOrder`.
  Identical configuration warnings are reported once per widget instance.

## Properties and attributes

Use camelCase for properties and kebab-case in HTML. A present boolean
attribute is true except for the literal `"false"`. Removing it restores the
default. Objects, arrays and functions are properties only.

| Attributes                                                                                        | Meaning                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-key`, `base-url`, `yields-api-url`, `borrow-api-url`                                         | Required API key and optional endpoint overrides.                                                                                                                             |
| `layout`, `yield-grouping`                                                                        | `compact` defaults to `flat`; `dashboard` defaults to `category`.                                                                                                             |
| `borrow-enabled`, `borrow-markets-scope`                                                          | Borrow requires `dashboard` and `category`. Scope `all` (default) offers all supported markets; `enabled` offers the project's markets. Existing positions remain manageable. |
| `variant`, `language`                                                                             | Host preset (`default`, `zerion`, `utila`, `finery`, `porto`) and language (`en` or `fr`; browser language with English fallback).                                            |
| `initial-chain`, `is-safe`, `institutional-wallets`                                               | Numeric chain ID to request when connecting, Safe mode and institutional wallet selection.                                                                                    |
| `disable-injected-provider-discovery`, `ton-connect-manifest-url`                                 | Disable EIP-6963 discovery or supply a TON Connect manifest.                                                                                                                  |
| `hide-account-and-chain-selector`, `hide-chain-selector`, `hide-network-logo`, `hide-gas-fee`     | Hide dashboard wallet controls, the header chain selector, network badges or estimated gas. Hiding gas leaves other fees visible.                                             |
| `disable-auto-scroll-to-top`, `disable-init-layout-animation`, `disable-resizing-input-font-size` | Disable page scrolling on navigation, the initial animation or amount text shrinking.                                                                                         |

For object and function properties, use `YieldWidgetConfiguration` for the
exact shapes:

- `walletPolicy` filters, orders and groups wallet IDs. `allow: []` hides all;
  `deny` wins over `allow`. Use the IDs supplied to `mapWalletFn`, or the
  reverse-DNS ID for injected wallets. `mapWalletFn` changes display details.
  Neither institutional wallets nor `variant: "finery"` can be combined with
  `externalProviders`.
- `yieldCategoryOrder` ranks categories, `yieldProviderOrder` ranks providers
  within a category, and `preferredTokenYieldsPerNetwork` selects a yield per
  network and token key. Use the exported `YieldCategory` and `YieldProviderId`.
- `validatorsConfig` sets allowed, blocked and preferred validator addresses
  per network, with `"*"` for networks without their own entry. Blocked wins.
  `preferredOrder: "listed"` ranks preferred addresses in the order supplied.
- `customTranslations` overrides strings by language under `translation`.
  `tokenIconMapping` and `chainIconMapping` supply icon URLs by symbol and
  network respectively, or functions that return them.

## URL parameters

The widget reads the document URL once, right after the task that connects it:
set the URL you want in that same task. Later changes have no effect. Avoid
these names for unrelated page parameters. Invalid values are ignored.

| Parameter       | Effect                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `embed`         | `true` or `1` enables Ledger Live mode. Institutional, external and Safe connectors take precedence over the Ledger Live connector. |
| `tab`           | Initial page: `earn`, `positions` or its alias `manage`, `activity`, or `borrow` when enabled.                                      |
| `token`         | `${network}-${address}` (`${network}-` for native tokens), or a symbol with `network`. Overrides `externalProviders.initToken`.     |
| `network`       | Initial network; defaults to the network prefix of the token key.                                                                   |
| `yieldId`       | Select a yield, its token and network.                                                                                              |
| `validator`     | Validator address to select.                                                                                                        |
| `balanceId`     | With `yieldId`, open this position once the wallet is on the yield's network.                                                       |
| `pendingaction` | With `yieldId`, open a position action such as `CLAIM_REWARDS`. Narrow it with `balanceId` and `validator`.                         |
| `accountId`     | Ledger account to select in Ledger Live mode.                                                                                       |

## Events, methods and slots

All events bubble and cross shadow roots. Only `yield-done` can be canceled
with `preventDefault()`. Listen before defining or appending
an element to catch the first events. Narrow `detail.event` or `detail.page`
before reading the corresponding `detail.properties`.

| Event                              | `detail`                                                                                                                                                                                                                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yield-track`                      | `{ event, properties }` for a tracked action.                                                                                                                                                                                                                                                                     |
| `yield-page-view`                  | `{ page, properties }` for a tracked page.                                                                                                                                                                                                                                                                        |
| `yield-mount-animation-complete`   | `null` when the initial animation completes.                                                                                                                                                                                                                                                                      |
| `yield-done`                       | `{ yieldId }` when the user presses **Done** after a yield transaction, before the widget leaves the result. See [leaving the page yourself](#leaving-the-page-yourself).                                                                                                                                         |
| `yield-chain-state`                | `{ selectedChainId, chainIds }` while the connected wallet can switch chains. A configuration write can repeat the same state. A deep link can report the old network before the switch. Never sent for a [raw host wallet](external-providers.md#raw-external-provider), whose networks have no public chain ID. |
| `yield-config-error`               | `{ issues }`, each with `path` and `message`. See [errors and warnings](#errors-and-warnings).                                                                                                                                                                                                                    |
| `yield-config-warning`             | `{ path, message }` for an ignored setting, dropped value or invalid method argument.                                                                                                                                                                                                                             |
| `yield-external-request-untracked` | `{ externalId, transactionId, status }` when Yield refuses to register a [request your wallet holds](external-providers.md#external-transaction-requests).                                                                                                                                                        |
| `yield-error`                      | `{ message }` on widget failure, each failed wallet start or refusal of a second widget.                                                                                                                                                                                                                          |

### Leaving the page yourself

Call `preventDefault()` on `yield-done`, before the listener returns, to take
the user elsewhere in your app. The widget then stays on the result. Without
it, the widget finishes the flow as usual.

```ts
widget.addEventListener("yield-done", (event) => {
  event.preventDefault();
  openPortfolio(event.detail.yieldId);
});
```

### Methods and slots

- `update(patch)` changes [live settings](#which-changes-take-effect).
- `switchChain(chainId)` requests a chain in the latest `chainIds`. In the
  `zerion` preset, use the `chain-picker` slot for your own picker on Earn and
  Positions. Without it, the widget supplies its own.
- `openHelp("getInTouch" | "whatIsStakeKit")` opens the help dialog, during
  maintenance and over the unavailable notice too. Use the `footer` slot for
  content such as a support button below the widget frame. It keeps your page's
  text styles.

`switchChain` and `openHelp` run after preceding configuration writes. Invalid
arguments, and `openHelp` on an element that is off the page or was refused as
a second widget, produce a warning. Don't write settings back on every chain event:
that can trigger another event with the same values.

## Styling

```ts
import type { SKAppearance } from "@stakekit/widget";

widget.appearance = {
  colorScheme: "system",
  colors: {
    light: { accent: "#6d5dfc" },
    dark: { accent: "#8b7dff", background: "#101014" },
  },
  radius: { control: "8px", card: "12px" },
  controlHeight: { lg: "52px" },
  font: { sans: "Inter, system-ui, sans-serif" },
  fontWeight: { semibold: "650" },
} satisfies SKAppearance;
```

`appearance` overrides the preset by role and applies live. Use `light` (the
base default), `dark` or `system`. The `porto` preset is always dark and
`utila` always light: they ignore `colorScheme`, so set their colors under
that scheme. Use CSS values and load fonts on the page.
`font.sans` also sets the font for figures. See `SKColorRole` for all roles.
`accent` derives `accentHover`, `onAccent`, `accentSoft`, `accentText` and
`focusRing`; `success`, `warning`, `danger` and `info` each derive their soft
tint. Explicit values win. `info` is independent of `accent`.

Size and position the element as an ordinary box. Style the rounded canvas
with `yield-widget::part(frame)` for its background, border, shadow, size or
margin. Internal custom properties, classes, `data-*` attributes and test IDs
are not public styling hooks.

## Frameworks

Load `/define` on the client before rendering so frameworks assign properties
rather than serializing objects as attributes. If different versions register
the same tag, the first definition wins and the widget logs a warning.

### React and Next.js

[React 19](../packages/examples/with-vite/src/app.tsx) supports `config` and
`onyield-track` in JSX with `import type {} from "@stakekit/widget/react"`.
Keep the configuration object stable when widget events cause a re-render.
In React 18 set object properties and attach native listeners through a ref.

React hydration doesn't assign custom element properties. The widget may
report that it never received `apiKey`. Render it client-only as in the
[Next.js example](../packages/examples/with-nextjs/src/app/widget/index.tsx)
(`next/dynamic` with `ssr: false`), or set `config` through a ref in an effect
before loading the definition:

```tsx
useEffect(() => {
  if (widget.current) widget.current.config = config;
  void import("@stakekit/widget/define");
}, [config]);

return <yield-widget ref={widget} config={config} />;
```

### Angular

Import `/define` in `main.ts`. Add `CUSTOM_ELEMENTS_SCHEMA` to the hosting
component and bind `[config]` and `(yield-chain-state)` as in the
[Angular example](../packages/examples/with-angular/src/app.ts).

### Vue

Tell the Vue compiler that `yield-widget` is a custom element. With Vite,
configure `@vitejs/plugin-vue` like this:

```ts
vue({
  template: {
    compilerOptions: { isCustomElement: (tag) => tag === "yield-widget" },
  },
});
```

```vue
<script setup lang="ts">
import "@stakekit/widget/define";
import type { YieldWidgetConfiguration } from "@stakekit/widget";

const config = { apiKey: "your-api-key" } satisfies YieldWidgetConfiguration;
</script>

<template>
  <yield-widget :config="config" @yield-track="console.log($event.detail)">
    <button slot="footer" type="button" @click="$emit('contact')">
      Contact support
    </button>
  </yield-widget>
</template>
```

For `vue-tsc`, add this declaration in the app (the widget ships no Vue types):

```ts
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

### Unset values in Vue and Preact

When a bound value becomes `undefined`, Preact sets the property to `""`. Vue
sets it to `""` over a string and to `0` over a number. The properties read them
like this:

- `""` unsets a string, number, object or function setting, and `0` unsets
  `initialChain`.
- `""` unsets a boolean that is set. On one that is not, it means `true`, as in
  Vue's `<yield-widget hideGasFee>`. Bind booleans to `true` or `false`.

`externalProviders` is the exception: `""` is an invalid wallet, which
disconnects the account and holds back other changes until you set a valid one.
To disconnect, set its `currentAddress` to `""`.

Inside `config` and `update()`, `""` and `0` are ordinary values: use
`undefined` to unset a setting there.
