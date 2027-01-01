# Yield Widget

`@stakekit/widget` is the Yield.xyz widget for staking, yield and borrowing
journeys, delivered as one custom element, `<yield-widget>`. React, Angular,
Vue and plain pages embed it the same way: set its configuration as
a `config` object or individual properties and attributes, listen to `yield-*`
DOM events and fill its two slots. It renders into its own open shadow root with
[Effect UI](https://effect.website), so it brings no framework into the host
and ships no stylesheet to import.

Upgrading from `0.0.x` (`SKApp`, `renderSKWidget`)? Read
[`MIGRATION.md`](packages/widget/MIGRATION.md).

## Install

```sh
pnpm add @stakekit/widget
```

| Entry                     | What it does                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@stakekit/widget`        | No side effects: types including `YieldWidgetElement`, the chain and yield constants and `defineYieldWidget()`, which defines the element.                                |
| `@stakekit/widget/react`  | Opt-in React 19 JSX declarations only. Import with `import type {} from "@stakekit/widget/react"` alongside `/define`.                                                    |
| `@stakekit/widget/define` | Defines `<yield-widget>` when imported, and types `document.querySelector("yield-widget")`.                                                                               |
| `dist/yield-widget.js`    | The same as `/define`, as a file for a `<script type="module">` from a CDN (`https://unpkg.com/@stakekit/widget@1/dist/yield-widget.js`). Its chunks load from beside it. |

Import `/define` (or call `defineYieldWidget()`) before your framework renders
`<yield-widget>`, so the framework sets your values as properties. Supported
browsers: Safari 17, Chrome 114, Firefox 125 and later.

## Quick start

```html
<yield-widget>
  <button slot="footer" type="button" id="contact-support">
    Contact support
  </button>
</yield-widget>
<script type="module" src="/src/main.ts"></script>
```

```ts
import "@stakekit/widget/define";

const widget = document.querySelector("yield-widget")!;
widget.addEventListener("yield-track", ({ detail }) => {
  if (detail.event === "Connected wallet") {
    console.log(detail.properties.address);
  }
});
widget.config = {
  apiKey: "your-api-key",
  layout: "dashboard",
  appearance: { colorScheme: "dark" },
};
document
  .querySelector("#contact-support")!
  .addEventListener("click", () => widget.openHelp("getInTouch"));
```

Complete hosts, built and loaded in a browser by the repository's checks, live
in [`packages/examples`](packages/examples): Vite with React 19, Next.js,
Angular, plain HTML and a CDN script. `MIGRATION.md` walks through each,
with the JSX typing for React 19 and the settings Angular and Vue need.
The package's `customElements` entry points editors at its Custom Elements
Manifest for tag, attribute, property, method, event, slot and CSS part hints.

Only one `<yield-widget>` per document runs at a time: a second one shows a
notice and dispatches `yield-error`. Remove the first before adding another.
The widget does not render on the server; load the definition on the client.

**Server-rendered React.** React sets no properties on a custom element while
it hydrates server-rendered HTML, so the widget receives no configuration and
reports that the API key was not received. Render the component that holds
`<yield-widget>` on the client only (in Next.js, `next/dynamic` with
`ssr: false`), or also assign `config` through a ref in an effect and load
the definition after it:

```tsx
useEffect(() => {
  if (widget.current) widget.current.config = config;
  void import("@stakekit/widget/define");
}, [config]);

return <yield-widget ref={widget} config={config} />;
```

## Configuration

For TypeScript, assign a complete `widget.config` or use `satisfies
YieldWidgetConfiguration` when building the object separately. This checks
combinations that separate property assignments cannot: Borrow requires the
dashboard, category grouping (the dashboard default) and, if supplied, a
Borrow-capable wallet. Institutional wallets and Finery exclude host wallets.

`widget.update({ language: "fr" })` patches only the supplied live fields
(`YieldWidgetUpdate`). Pass `undefined` to unset one. Nested values such as
`appearance` are replaced, not merged. Assigning `config` again replaces
**all** requested fields, including those set through attributes. In a batch,
later writes win. Reading `config` gives a shallow snapshot of the request,
not the widget's resolved defaults. Use the error and warning events to
detect rejected or ignored settings.

Each field is also a property of the
element; each top-level string, boolean or enum field is also a kebab-case
attribute (`apiKey` is `api-key`). Objects, arrays and functions are
properties only.

Common fields:

- the required `apiKey`, and the API URLs
- `appearance`: Color Roles per color scheme, a `light`, `dark` or `system`
  color scheme, radius, control heights, font and weights
- `layout`: `"compact"` (the default) or `"dashboard"`
- `variant`: a host integration preset
- initial chain and yield preferences
- translations, icon mappings, and declarative wallet filtering, grouping and
  ordering through `walletPolicy`
- external wallet providers and Borrow

Writes made in the same task are checked together as one configuration. An
invalid initial configuration shows the widget-unavailable notice and
dispatches `yield-config-error`; an invalid update is rejected whole, with
`yield-config-error`, and the widget keeps what it applied before. It
remembers the rejected update: `config` and the properties read it back, and
the next write that makes the whole configuration valid applies all of it.
Until then, each batch of writes is rejected and reported again. An
`update()` patch that is invalid by itself, such as one with a fixed field or
an unknown language, leaves nothing behind. Invalid
values inside `appearance` and some lists are dropped with a
`yield-config-warning`. Set a property to `undefined`, or remove its
attribute, to unset it.

Most fields apply live. The API settings are read at mount and the wallet
settings when the wallets start; changing one later keeps the first value and
dispatches `yield-config-warning`. Replace the element to apply it. A changed
`layout` waits until the user leaves a transaction under way or its result.
`MIGRATION.md` lists the attributes and which fields are read when.

The package exports the supported chain constants, yield categories, wallet
types, Wallet Policy, transaction metadata types and `SKAppearance`. Prefer
those exports over copying their shapes into host code.

### URL parameters

The widget reads these query parameters from the page's URL once, when the
element connects, so a link can open it at a yield, a position or an action.
Later URL changes have no effect until you replace the element. They share the
URL with your page: avoid these names for your own parameters. An invalid value
is ignored.

| Parameter       | Effect                                                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `embed`         | `true` or `1` runs the widget in Ledger Live mode, with the Ledger Live wallet in place of the wallet list. Any other value is ignored. |
| `tab`           | The first page: `earn`, `positions` or `manage` (the same page), `activity`, or `borrow` where Borrow is enabled.                       |
| `token`         | The token to select in Earn: `${network}-${address}` (`${network}-` for a native token), or a symbol together with `network`.           |
| `network`       | The network to start on. Defaults to the one `token` starts with.                                                                       |
| `yieldId`       | The yield to select in Earn, with its token and network.                                                                                |
| `validator`     | The address of the validator to select.                                                                                                 |
| `balanceId`     | With `yieldId`, opens that position.                                                                                                    |
| `pendingaction` | With `yieldId`, opens that action of the wallet's position, such as `CLAIM_REWARDS`; `balanceId` and `validator` narrow which one.      |
| `accountId`     | In Ledger Live mode, the Ledger account to select.                                                                                      |

## Events, methods and slots

| Event                              | `detail`                                                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `yield-track`                      | `{ event, properties }`: a tracked action                                                                                        |
| `yield-page-view`                  | `{ page, properties }`: a tracked page                                                                                           |
| `yield-mount-animation-complete`   | `null`                                                                                                                           |
| `yield-chain-state`                | `{ selectedChainId, chainIds }` of the wallet                                                                                    |
| `yield-config-error`               | `{ issues }`: the configuration was rejected                                                                                     |
| `yield-config-warning`             | `{ path, message }`: a value was dropped                                                                                         |
| `yield-external-request-untracked` | `{ externalId, transactionId, status }`: Yield refused to register a [request your wallet holds](#external-transaction-requests) |
| `yield-error`                      | `{ message }`: the widget or its wallets failed, or it does not run                                                              |

Every event bubbles and crosses shadow roots; `YieldWidgetEventMap` types
them. Listen before you append the element to catch the first ones.

- `update(patch)` changes [live configuration](#configuration).
- `switchChain(chainId)` switches the connected wallet to one of
  `yield-chain-state`'s `chainIds`.
- `openHelp("getInTouch" | "whatIsStakeKit")` opens the help dialog.
- The `footer` slot renders below the widget's frame. The `chain-picker` slot
  replaces the widget's network picker for a variant that hides the header's
  wallet controls (`zerion`).

## External providers

Use `externalProviders` when your application already manages the user's
wallet. The host owns the wallet connection, active account and chain. The
widget calls your adapter to request signatures, switch chains and submit
transactions. The adapter implements `SKWallet`; it is not a raw EIP-1193
provider or a wallet SDK client.

```ts
import "@stakekit/widget/define";
import { EvmChainIds, type SKWallet } from "@stakekit/widget";

export const mountWithHostWallet = (
  container: Element,
  wallet: SKWallet,
  address: string,
  chainId: number
) => {
  const widget = document.createElement("yield-widget");
  widget.apiKey = "your-api-key";
  widget.externalProviders = {
    type: "generic",
    provider: wallet,
    currentAddress: address,
    currentChain: chainId,
    supportedChainIds: [EvmChainIds.Arbitrum, EvmChainIds.Polygon],
  };
  container.append(widget);
  return widget;
};
```

Implement `wallet` using your wallet SDK:

| Method                                        | Contract                                                                                                                                                                                                                          |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signMessage(message)`                        | Return `{ type: "success", signature }`, `{ type: "cancelled" }` when the user declines, or `{ type: "error", error }`.                                                                                                           |
| `switchChain(chainId)`                        | Switch the host wallet and resolve when the switch completes. Publish the new `currentChain` through `externalProviders`.                                                                                                         |
| `sendTransaction(tx, txMeta)`                 | Sign and broadcast the transaction. Return `{ type: "success", txHash }`, `{ type: "cancelled" }` when the user declines, `{ type: "error", error }`, or `{ type: "error", error, txHash }` when it was broadcast before failing. |
| `getTransactionStatus(externalId)` (optional) | Look up a request `sendTransaction` accepted as `{ type: "pending", externalId }`. See [External Transaction Requests](#external-transaction-requests).                                                                           |

A bare string is not a result: the call fails and the element dispatches
`yield-config-error` naming the callback. `{ type: "cancelled" }` shows a
cancellation notice with a retry instead of an error. `error` text, and the
message of a rejected Promise, is shown to the user.

Always return the hash once a transaction was broadcast, even if the user left
the transaction steps meanwhile: while it stays mounted, the widget still
registers that hash with the API. Include `txHash` with an `error` when the
transaction was broadcast before the failure (for example a receipt timeout);
without it, the widget treats the step as not broadcast and lets the user sign
it again.

Use `SKWallet` to type the adapter. Transaction inputs are the widget's `SKTx`
and `SKTxMeta`, not a wallet SDK's transaction types. Narrow `tx.type` before
converting its payload for your SDK. Bind SDK methods or wrap them in arrow
functions if they depend on `this`.

Reject callback promises when the wallet rejects an operation. Do not return
an empty signature or a fabricated transaction hash to indicate failure.

### External Transaction Requests

A wallet that approves transactions before broadcasting them, for example
after several signers approve, can implement the optional
`getTransactionStatus(externalId)` callback. `sendTransaction` may then
resolve as soon as the wallet accepts the request:

```ts
{ type: "pending", externalId: "workspace:request-28" }
```

Return `pending` only when `txMeta.externalRequest` is `true`. The widget sets
it for staking transactions that Yield records, and only when your wallet
implements `getTransactionStatus`. Other calls, including the approvals and
conversions the widget sends for Zama confidential vaults, never receive it.
For those, resolve with an immediate result; `pending` fails as an invalid
result. Borrow and `signMessage` are unchanged.

`externalId` is your permanent, non-secret ID for the request: 1 to 255
characters, unique within your Yield project. Return the same ID when the
widget calls `sendTransaction` again for the same `txMeta.txId`. The widget
registers it with Yield immediately and retries a failed registration with
that ID; it never sends the transaction again while the request is
unresolved. Until Yield acknowledges the ID, leaving the transaction steps
asks for confirmation; closing the page before then can lose the request.
If the user leaves while Yield can't be reached, the widget keeps retrying for
as long as it stays mounted. If Yield refuses the ID, for example because
another transaction uses it, the widget dispatches
`yield-external-request-untracked` with Yield's HTTP `status` (409 or 412) at
the first refusal, once per request. Yield does not track that request: cancel
it in your wallet, or keep the event's IDs for support. The widget sends no
event when it can't tell whether Yield registered the ID, for example offline.
Once Yield has the ID, any user with the same wallet can reopen the widget, on
any device, and continue the original action.

`getTransactionStatus(externalId)` is read-only. Resolve with an
`SKTransactionStatus`:

| Status                                       | Meaning                                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `pending`, `approved`                        | Waiting for approval, or approved but not broadcast. Optional `approvals: { received, required }` and an http(s) `url`. |
| `broadcast`                                  | Broadcast with `txHash`. The widget submits the hash to Yield, which tracks the transaction on-chain.                   |
| `rejected`, `cancelled`, `failed`, `expired` | Definitive. The widget reports it to Yield and the action ends.                                                         |
| `not_found`                                  | The request is not visible to this user. Not an outcome: the widget keeps waiting.                                      |

Approval alone is still pending. A rejected Promise or an invalid status, for
example a broadcast without a hash, is a temporary lookup failure: the widget
retries later and never ends the request or asks to sign again for it. The
widget checks outstanding requests while it is open for the same wallet: every
30 seconds, or every 3 seconds for the first minute the transaction steps wait
for one. While there are none it slows down, to once every 5 minutes. It pauses
while its page is hidden and checks at once when the page shows again. Passing
a new `provider` object for the same wallet, for example on each render, changes
none of this: the next check uses the new object, and an answer the previous one
still gives counts. When nobody has it open, Yield learns the outcome the next time
someone does. To update Yield without the widget, report the outcome yourself
with `PUT /v1/external-transactions/:externalId/outcome`
(`{ status: "BROADCASTED", hash }` or an unsuccessful status). It answers 404
until the widget registered the ID; retry later.

### Live updates

Changes to `currentChain`, `currentAddress`, `supportedChainIds` and provider
callbacks apply live: assign a new `externalProviders` object with the changed
values. Each assignment replaces the whole value; it does not merge.

`externalProviders` must be present from mount on: adding or removing it later
is a `yield-config-error`. While the host wallet is disconnected, keep it and
set `currentAddress` to `""`, not `null` or `undefined`. Restoring the address
reconnects the provider.

Right before each request, the widget compares `currentAddress`,
`currentChain` and `supportedChainIds` with the account and network the request
is for, and asks your wallet nothing if they differ. Once your `switchChain`
resolves, the widget uses the new chain until you report another account, or
another `currentChain` than before; publish the new `currentChain` too.

Deferred signing and transaction operations use the current provider callbacks
when execution starts. Updating an adapter does not cancel an operation that
has already started.

### Chain selection

- `currentChain` is the host wallet's actual chain, including on initial
  connection. Always pass the chain ID your wallet reports, even one the
  widget doesn't support: the widget then shows the account on an unsupported
  network and asks for no signature until the wallet changes chain. If
  omitted, the widget uses the first supported configured chain. Pass it
  explicitly rather than relying on chain ordering.
- `supportedChainIds` filters the chains the adapter supports. Omitting it
  allows all chains in the widget's configured topology. It does not add chains
  to that topology. A chain ID the widget doesn't support is dropped with a
  `yield-config-warning`, so you can pass your wallet's whole list.
- A list that leaves no chain the widget supports, including `[]`, is a
  `yield-config-error`, not "disconnected". The widget then shows its "Network
  not supported" notice and asks for no signature. So does a list with no
  chain enabled for your API key. Pass a list with an enabled chain to recover.
- A `currentChain` outside the allowed chains is unsupported. The widget keeps
  showing the host's account, but disables signing and transactions.
  **Switch network** calls your `switchChain`; you can also update the host
  chain or the supported list to restore a usable connection.

`switchChain` only receives chains the widget supports. The exported
`EvmChainIds`, `MiscChainIds` and `SubstrateChainIds` constants name them, and
`SupportedSKChainIds` is the union of their values.

### Borrow support

For staking without Borrow, use `SKWallet` and `borrowEnabled: false`. The
Borrow callbacks are not required.

To enable Borrow with an external provider, set `borrowEnabled: true` and pass
an `SKBorrowWallet`. It extends `SKWallet` with two required callbacks, and the
widget rejects the configuration when either is missing:

- `sendBorrowTransaction(tx, txMeta)` receives `SKBorrowTx` and
  `SKBorrowTxMeta` and resolves with an `SKBorrowTxResult`.
- `signTypedData(typedData, txMeta)` receives an `SKEip712TypedData` Borrow
  authorization and the same `SKBorrowTxMeta`, and resolves with an
  `SKBorrowSignatureResult`.

Both results are discriminated by `type`:

| Result                                                           | Meaning                                                                                             | Widget behavior                                          |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `{ type: "success", txHash }` / `{ type: "success", signature }` | Broadcast or signed. Resolve as soon as the transaction is broadcast; do not wait for confirmation. | Continues the flow.                                      |
| `{ type: "cancelled" }`                                          | The user declined in the wallet.                                                                    | Shows a cancellation notice and lets the user try again. |
| `{ type: "error", error }`                                       | Failed; nothing was broadcast.                                                                      | Shows `error` and lets the user retry the step.          |
| `{ type: "error", error, txHash }`                               | Broadcast, then failed (for example a receipt timeout). Transactions only.                          | Tracks `txHash` instead of asking to sign again.         |

Always include `txHash` once a transaction was broadcast; omitting it lets the
user sign the same step again, which can send it twice. A rejected Promise is
treated as an `error` without `txHash`, using the `Error` message or rejected
string.

The EVM `SKBorrowTx` keeps the API's transaction type: `"0x0"` (legacy, with
`gasPrice`) or `"0x2"` (EIP-1559, with `maxFeePerGas` and
`maxPriorityFeePerGas`). Fee fields are `undefined` when the API does not quote
them; estimate them in the host wallet.

EVM transactions (`SKTx` and `SKBorrowTx`) carry no `nonce`; the host wallet
selects it when signing.

`borrowEnabled` alone decides whether Borrow can use the provider; there is no
separate provider flag. Do not cast a staking-only adapter to `SKBorrowWallet`
to satisfy a compiler error.

`borrowMarketsScope` selects the market catalog offered for new borrows:
`"all"` (default) lists every supported market, and `"enabled"` lists only the
markets enabled for your API key's project. Existing positions stay visible and
manageable in either mode. Live updates switch the listed catalog.

### Zama confidential vaults

Zama deposits need the optional `signZamaPermit(typedData, meta)` callback on
`SKWallet` (and therefore on `SKBorrowWallet`). It signs the EIP-712 permit
that reveals confidential balances and resolves with an `SKZamaPermitResult`.
Without it, the widget blocks Zama deposits, because the balance could not be
revealed to withdraw.

Zama encryption runs in a Web Worker. Hosts built with webpack, Turbopack or
Vite copy its script from `dist` automatically, and the widget starts it from
that copy after a same-origin `HEAD` request finds it (`connect-src 'self'`).
Otherwise, for example in Angular, with the CDN file or a cross-origin
Next.js `assetPrefix`, it starts a copy inlined into a lazy chunk from a `blob:`
URL, which needs `worker-src blob:` (or `data:`). If neither works, encryption
runs on the page's main thread.

### Wallet connection inside a host's modal dialog

Wallet SDK modals (WalletConnect/Reown AppKit, TON Connect, and the Solana
and Stellar wallet pickers) render into the page's `body`, outside the
widget. Inside a host's **modal** dialog they may not take presses or focus.
Do not host the widget in a modal dialog, or make that dialog non-modal; a
host wallet passed through `externalProviders` opens no wallet SDK modal.

## Styling

Theme the widget with `appearance`; every value is a CSS value, and changes
apply live:

```ts
import type { SKAppearance } from "@stakekit/widget";

widget.appearance = {
  // "light" (the default), "dark", or "system" to follow the OS preference.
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

Colors are set by Color Role (`SKColorRole`): `background`, `surface`,
`surfaceHover`, `surfaceRaised`, `border`, `borderStrong`, `text`,
`textMuted`, `textSubtle`, `accent`, `accentHover`, `onAccent`, `accentSoft`,
`accentText`, `success`, `successSoft`, `warning`, `warningSoft`, `danger`,
`dangerSoft`, `info`, `infoSoft`, `focusRing` and `scrim`. Setting `accent`
alone also adjusts `accentHover`, `accentSoft`, `accentText` and
`focusRing`; setting `success`, `warning`, `danger` or `info` adjusts its soft
tint. `info` is its own hue, so setting `accent` leaves it as it is. A role
you set explicitly is used as given. Setting `font.sans` sets the font of
figures too; the page must load the font. An invalid value is dropped with a
`yield-config-warning`; the rest of the configuration still applies.

The only styling hook is the `frame` part, the widget's rounded canvas:
style its background, border, shadow, size and margin with
`yield-widget::part(frame) { … }`. The `yield-widget` element itself is an
ordinary box. The widget's CSS custom properties, class names, `data-*`
attributes and test ids are not part of the contract.

## Upgrading

From `0.0.x` to `1.0`: [`MIGRATION.md`](packages/widget/MIGRATION.md) lists
every removed or changed item with its replacement. Use `config` for complete
settings and `update()` for live changes. Existing individual properties and
attributes still work. Fix incompatible Borrow and wallet combinations flagged
by TypeScript. Missing or non-callable wallet methods now report
`yield-config-error` during configuration. For `yield-track` and
`yield-page-view`, narrow `detail.event` or `detail.page` before reading the
corresponding `detail.properties` fields. In React 19, replace any local
`yield-widget` JSX declaration with the type-only `/react` import.

IRISnet now uses `irishub-2`. If your wallet integration uses the Cosmos
chain ID, replace `irishub-1` with `irishub-2`. The Yield network name
remains `irisnet`.

Borrow, Manage, Activity, position details and transaction screens now load
on demand. On a slow connection, users may see a spinner when first opening
a screen. If it fails to load, they can select **Try again**. If you serve
`dist/yield-widget.js` yourself, serve the matching JavaScript chunks beside
it, not just the entry file. If you bundle `@stakekit/widget/define`, deploy
all the chunks your bundler emits.

Fast responses now skip loading placeholders. Longer waits reserve space for
the content, and refreshing a chart or loading another page keeps the current
results visible. Chart values now align along the right edge and stay inside
the plot from the first draw. No host changes are needed. Buttons still
disable as soon as you submit.

In the Dashboard, navigating within a split page now fades just the pane
that changes. The other pane keeps its scroll position and open sections.
Borrow market details use the same cards as Earn. No host changes are needed.

Review now shows submitted amounts while estimates load. Back restores the
unfinished form, and returning to Manage restores the list position. Changing
wallets clears unfinished amounts. Where data permits, forms show the estimated
effect on the position before submission. Charts distinguish missing history
from a failed request. Amounts pasted in another number format are accepted
only when the decimal separator is clear.

On a position, Withdraw and Supply keep the accent color even when rewards
are ready to claim. Review puts warnings above the terms and risk links.
If the gas balance is unknown, users can retry the check without blocking
confirmation. Only a known shortfall changes Confirm to **Confirm anyway**.

Changing `layout` while a transaction is under way no longer takes effect at
once: the widget keeps the transaction and its result on screen and switches
when the user leaves them. The new layout then opens on its first page. Other
changes in the same update still apply at once.

Dashboard tabs keep their size as wallet controls load. The network picker
shows progress on the selected row and closes when the wallet switches.
Fast switches skip the wallet confirmation prompt in the picker.

External providers can now implement `getTransactionStatus(externalId)` and
resolve `sendTransaction` with `{ type: "pending", externalId }` when
`txMeta.externalRequest` is `true`; see
[External Transaction Requests](#external-transaction-requests). Wallets
without `getTransactionStatus` need no changes. If your code switches
exhaustively over `SKTransactionResult`, handle the new `pending` member. A
non-function `getTransactionStatus` now reports `yield-config-error`. Listen
for `yield-external-request-untracked` to learn of a request your wallet holds
that Yield refused to track, and cancel it or pass its IDs to support.

Yield and Borrow transactions now end the same way. Cancel or Back returns to
Review while nothing was sent; in Borrow it used to return to the form. Once a
transaction was sent, or the host wallet holds it for approval, every way out
leads to the page the user started from, never to a Review that could send it
again. Two cases differ: a confidential vault's wrap or approval alone still
returns to Review, which resumes it instead of sending it again, and leaving an
action continued from Activity returns to its details. `yield-track`
reports `Action steps cancelled` each time the user goes back to Review from
the transaction steps, in Borrow too, so expect more of these events. No host
changes are needed.

In Earn, entering an amount, or picking a validator or provider, now fixes the
token and yield it was entered for: balance updates, tab switches and Back no
longer change them. Connecting a wallet where none was connected keeps a deep
link's selection and what the visitor entered, when the wallet's network offers
it. If the chosen yield is no longer offered, the choice and its amount are
cleared together.

The widget now follows account changes and disconnects made in Solana, Tron,
Substrate and TON wallets, and in every WalletConnect wallet, as it does for
EVM: it updates its connection and ends a transaction flow the previous account
started. Wallets that send no such event behave as before. Declining a request
reads as a cancellation in every wallet, and declining a Stellar signature no
longer disconnects it. Users of Polkadot over WalletConnect must connect once
more, as the widget now asks for Asset Hub, where staking runs. The API, not
the public Solana RPC, broadcasts for Solana wallets that only sign. A Safe
transaction is proposed once: retrying resumes the proposal still waiting for
the Safe's owners.

`externalProviders.currentChain` and `supportedChainIds` now accept any chain
ID, typed `number`. `SKExternalProviders.supportedChainIds` is now a
`ReadonlyArray<number>`: code that changes the array in place, or passes it on
as a mutable one, must copy it first. Pass the chain your wallet is really on.
Before, a chain the widget didn't know rejected the whole update, and the
widget kept showing the previous account and chain. Now it shows the new
account on an unsupported network and asks for no signature there. If you left
`currentChain` out for such a chain, pass it. The widget also compares your
wallet's account and chain right before each request, and asks nothing once
either has changed. Unknown IDs in `supportedChainIds` are dropped with a
`yield-config-warning`; a list that leaves no supported chain is a
`yield-config-error`. When the wallet is on a chain your project doesn't enable
but supports one it does, the widget shows its pages with **Switch network**
instead of the full "Network not supported" notice. The translation key
`help_modals.network_not_supported.switch_network` is gone.

A rejected configuration update is no longer forgotten. The widget still shows
the last valid configuration, but reading `config` or a property now returns
what you wrote, and the next write that makes the whole valid applies all of
it. Before, a wallet change set together with an invalid value was lost, even
after you fixed that value. If you relied on the rollback, set the field back
yourself: while the request stays invalid, every later write is rejected too
and dispatches `yield-config-error` again. An `update()` patch that is invalid
by itself, and adding or removing `externalProviders`, still leave nothing
behind.

Only `embed=true` and `embed=1` in the page's URL turn on Ledger Live mode.
Any other value, such as `embed=false`, used to turn it on too and replaced
the wallet list. If you open the page from Ledger Live with another value, use
`embed=true`. The README now lists the
[URL parameters](#url-parameters) the widget reads.

A missing `apiKey` is now reported as not received instead of "invalid value".
The usual cause is a `<yield-widget>` that React rendered on the server: see
[Quick start](#quick-start) for rendering it on the client or assigning
`config` through a ref.

`txMeta.providersDetails` in `sendTransaction` names who runs the action again,
as in `0.0.x`. A yield without validators, such as a vault, sends its own
provider instead of an empty list; a validator with no name or a blank one is
sent with its address as `name` instead of being left out; and `rewardType` is
set (`"apr"`, `"apy"`). If your signing screen shows this list, expect an entry
for every yield.

A wallet connected on a network your project doesn't enable now stays visible.
The header shows its account and an "Unsupported network" control that opens
the network picker, with Disconnect where the user can disconnect from the
widget. Earn's main button reads **Switch network**, and Manage and Activity
offer the same. With `externalProviders`, Earn shows this button too, and it
calls your `switchChain`. The options that hide the header's wallet controls
still hide them. A wallet that supports none of your networks gets a
**Disconnect** button on these pages instead, where the user can disconnect
from the widget. No host changes are needed.

Borrow always shows the health factor, LTV and max LTV the API reports,
including for Aave accounts in e-mode, and refreshes them every minute while
they are on screen. Expect one more request a minute for each Borrow
integration and page of markets. The liquidation warnings follow the health
factor alone when there is one. A first borrow on an isolated market shows its
figures as an estimate, which can warn but never blocks. In the Dashboard,
Manage lists a balance in a market that is no longer available with "This
market is closed", or "Market details unavailable" when the widget can't read
the market. If a market stops lending while someone fills in a borrow, the form
keeps what they entered and says "You can't borrow from this market right now."

Borrow can now send an `UNWRAP` transaction, for example after withdrawing
wrapped ETH collateral. `SKBorrowTxMeta.txType` gains `"UNWRAP"` and
`"unknown"`, which stands for a type the Borrow API added after your widget
version. If your wallet switches on `txType`, handle both, and sign an
`"unknown"` transaction like any other. Borrow waits up to about five minutes
for a transaction to confirm before offering **Try again**, as Earn does.

Manage lists every position the wallet holds. A yield you removed from your
project still shows its name and opens its page, so users can exit. When the
API can't check a yield, Manage says so and offers a retry instead of an empty
list; a position read earlier stays, marked "Not up to date". One line under
the total says what it excludes. If you translate
`portfolio.summary.excludes_confidential`, replace it with
`portfolio.summary.left_out` and the `portfolio.summary.left_out_*` keys.
Borrow does the same for a lending provider it can't read: positions at the
others stay usable, and Manage names the provider. A Borrow form whose figures
come from an earlier read says so, offers a retry, and warns about risk without
blocking.

The widget no longer waits for a wallet while it loads. A wallet that doesn't
answer delays the start by five seconds at most, and one that answers later
still connects unless the user has chosen another. With `?network=` or
`?yieldId=`, the widget first shows the wallet's current network and moves once
the wallet switches, so `yield-chain-state` can report the old network first. A
link never asks a wallet for a network it doesn't offer, such as one missing
from `externalProviders.supportedChainIds`.
It keeps one wallet connected at a time: connecting another replaces it, and a
reload restores only the one used last. **Disconnect** always ends the
connection in the widget, even when the wallet can't be reached. After it, no
page load connects a wallet until the user connects one again, even when an
extension still approves your page; Ledger Live, Safe and `externalProviders`
wallets still connect by themselves. If the widget can't start, its notice
offers **Try again**, and it tries by itself when maintenance ends; each failed
start dispatches `yield-error`. A TON wallet on a test network is refused with
a message.

The widget has one open wallet request per transaction at a time. A user who
leaves and comes back while the wallet still asks waits for that request, so
`sendTransaction` isn't called a second time meanwhile. It is called again when
the user retries a transaction that was declined, refused or dropped. Before a
continued or later step, the widget reads the action again: if another tab or
device already sent the step, the wallet isn't asked. If it can't tell whether
a transaction was sent, it says so, and **Try again** checks before sending
anything.

Confirming a Review whose transaction has expired, or a Solana one older than
60 seconds, prepares it again first. If anything the user saw has changed, they
confirm once more. This can create a second action through the API; the first
one is never sent. The steps page and Activity refuse a transaction as expired
only by a deadline the API gives. A later Solana or TRON step goes to the wallet
even when its network may find it too old, as the wallet may renew it.

Activity continues only actions paid to the connected wallet. The details of
any other action show its receiver in full. If you create exits to another
address through the API, their remaining steps can't be signed in the widget.
Activity titles use the past tense only for completed actions, unstaking reads
"Unstaked", and a failed Borrow history says so and offers a retry.

When the API answers 403 to creating a Yield action, the widget offers no
retry. It says "This isn't available. It may be restricted in your region."
unless the API's error has its own copy, which it shows instead. When the API
blocks the user's region before the wallets start, every page keeps saying so
after the notice is closed, instead of loading without end.
After opening an identity verification, users can check its status at once.

Earn now says why its button is disabled when the wallet's balance can't be
read, and offers a retry. A network without yields says so and leads to another
network, or to **Connect wallet** without a wallet; in the Dashboard, one
"Earn" tab replaces the category tabs meanwhile. A token without a price shows
no fiat value instead of "$0.00". Validator search follows `validatorsConfig`
in every layout; the Dashboard used to list validators you had blocked. When
validators can't be loaded, the list says so and offers a retry.

Where the page can't use storage, such as a sandboxed iframe without
`allow-same-origin`, the widget now starts and keeps its state in memory until
the page reloads. When storage is full, accepted terms of use count for the
page, and the widget asks again after a reload. Revealed confidential balances
are forgotten when the wallet's account changes and when the widget is removed.
Dialogs keep their content when a phone is rotated, and controls show their
state in high-contrast (forced colors) mode.

## Development

This repository uses the pnpm version pinned by mise:

```sh
mise exec -- pnpm install
mise exec -- pnpm dev
```

`pnpm dev` serves the playground (`packages/widget/playground`, port 5174),
which is also the page `build:website` produces for preview deployments. It
mounts `<yield-widget>` the way a host does, against the real API, configured
from its panel and the page link, with `footer` and `chain-picker` slot
samples, the host methods, and a log of every `yield-*` event. API key and URL
overrides stay in the browser's localStorage; the defaults come from
`VITE_API_KEY`, `VITE_API_URL`, `VITE_YIELDS_API_URL` and
`VITE_BORROW_API_URL` (see `packages/widget/.env.example`). `?gallery` lists
the Design System's Cases; on the dev server, Effect UI's DevTools attach, and
`?devtools` mounts the widget's root directly in a shadow root.

**Wallet `scripted`** passes a host wallet through `externalProviders` that
signs nothing and returns fake hashes. **Wallet `injected`** wraps the
browser's EVM wallet (`window.ethereum`), so transactions are really signed and
broadcast. In both modes `window.skDev.wallet` decides how each wallet request
is answered (`success`, `cancelled`, `error`, `errorWithHash`, `reject`,
`hold`), can release a held answer, and changes the account or chain without
remounting. Every request is logged. Run `skDev.wallet.help()` in the console
for the full list.

Useful checks are `mise exec -- pnpm lint`, `mise exec -- pnpm test`, and
`mise exec -- pnpm check`. Contributor workflow and codebase conventions live
in [`AGENTS.md`](AGENTS.md).
