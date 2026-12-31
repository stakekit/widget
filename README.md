# StakeKit Widget

StakeKit Widget is an embeddable React interface for staking, yield, and
borrowing journeys. It is published as both a React component and an imperative
browser renderer.

## Install

```sh
pnpm add @stakekit/widget
```

React 19 or newer is required when using the component entrypoint.

## React

```tsx
import "@stakekit/widget/style.css";
import { SKApp } from "@stakekit/widget";

export function Staking() {
  return (
    <SKApp
      apiKey={import.meta.env.VITE_API_KEY}
      appearance={{ colorScheme: "dark" }}
    />
  );
}
```

In Next.js, render `SKApp` from a client component. See the
[`with-vite`](packages/examples/with-vite) and
[`with-nextjs`](packages/examples/with-nextjs) examples for complete hosts.

## Browser renderer

Use the bundled entrypoint when the host does not render React components:

```ts
import "@stakekit/widget/style.css";
import { renderSKWidget } from "@stakekit/widget/bundle";

const widget = renderSKWidget({
  container: document.querySelector("#stakekit-widget")!,
  apiKey: "your-api-key",
  appearance: { colorScheme: "dark" },
});

widget.rerender({
  apiKey: "your-api-key",
  appearance: { colorScheme: "system" },
});
widget.unmount();
```

Only one Widget Instance may be mounted in a browser document at a time.
Unmounting it before mounting another instance is supported.

## Configuration

`SKAppProps` and `BundledSKWidgetProps` are the source of truth for supported
configuration. Import those types from the same entrypoint as the integration:

```ts
import type { SKAppProps } from "@stakekit/widget";
import type { BundledSKWidgetProps } from "@stakekit/widget/bundle";
```

Common options include:

- API endpoints and the required `apiKey`
- `appearance`: Color Roles per color scheme, a `light`, `dark` or `system`
  color scheme, radius, control heights, font and weights
- `layout`: `"compact"` (the default) or `"dashboard"`; the deprecated
  `dashboardVariant` flag still maps to it, and `layout` wins when both are set
- initial chain and yield preferences
- translations, icon mappings, and declarative wallet filtering, grouping, and
  ordering through `walletPolicy`
- external wallet providers and borrowing support
- tracking callbacks

Configuration passed after mount is normalized and becomes live where the
running widget can safely consume it. Wallet topology, including connector
mode, provider presence, connector construction, and related wallet setup, is
fixed during bootstrap. Remount the widget to change it.

The package exports the supported chain constants, yield categories,
wallet types, Wallet Policy, transaction metadata types, and `SKAppearance`. Prefer
those exports over copying their shapes into host code.

## External providers

Use `externalProviders` when your application already manages the user's
wallet. The host owns the wallet connection, active account, and chain. The
widget calls your adapter to request signatures, switch chains, and submit
transactions. This adapter implements `SKWallet`; it is not a raw EIP-1193
provider or a wallet SDK client.

### React setup

Pass the host's wallet state as props. This example limits the widget to
Arbitrum and Polygon, which must also be available in its configured wallet
topology:

```tsx
import "@stakekit/widget/style.css";
import {
  EvmChainIds,
  SKApp,
  type SKWallet,
  type SupportedSKChainIds,
} from "@stakekit/widget";

export function ExternalWalletWidget({
  apiKey,
  wallet,
  address,
  chainId,
}: {
  apiKey: string;
  wallet: SKWallet;
  address: string;
  chainId: SupportedSKChainIds;
}) {
  return (
    <SKApp
      apiKey={apiKey}
      borrowEnabled={false}
      externalProviders={{
        type: "generic",
        provider: wallet,
        currentAddress: address,
        currentChain: chainId,
        supportedChainIds: [EvmChainIds.Arbitrum, EvmChainIds.Polygon],
      }}
    />
  );
}
```

Implement `wallet` using your wallet SDK:

| Method                                           | Contract                                                                                                                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signMessage(message)`                           | Return the signature string, `{ type: "success", signature }`, `{ type: "cancelled" }` when the user declines, or `{ type: "error", error }`.                                                                                               |
| `switchChain(chainId)`                           | Switch the host wallet and resolve when the switch completes. Publish the new `currentChain` through props.                                                                                                                                 |
| `sendTransaction(tx, txMeta)`                    | Sign and broadcast the transaction. Return its hash, `{ type: "success", txHash }`, `{ type: "cancelled" }` when the user declines, `{ type: "error", error }`, or `{ type: "error", error, txHash }` when it was broadcast before failing. |
| `getTransactionStatus(externalId)` (optional)    | Look up a request `sendTransaction` accepted as `{ type: "pending", externalId }`. See [External Transaction Requests](#external-transaction-requests).                                                                                     |
| `onExternalRequestUntracked(request)` (optional) | Learn of a request your wallet holds that Yield refused to track.                                                                                                                                                                           |

`{ type: "cancelled" }` shows a cancellation notice with a retry instead of an
error. `error` text, and the message of a rejected Promise, is shown to the
user.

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
another transaction uses it, the widget calls the wallet's optional
`onExternalRequestUntracked({ externalId, transactionId, status })` with
Yield's HTTP `status` (409 or 412) at the first refusal, once per request. Yield
does not track that request: cancel it in your wallet, or keep the IDs for
support. It calls the wallet that accepted the request, even if you have passed
another one since. The widget does not call it when it can't tell whether Yield
registered the ID, for example offline. Once Yield has the ID, any user with the
same wallet can reopen the widget, on any device, and continue the original
action.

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
retries later and never ends the request or asks to sign again for it. After a
rejected lookup it stops showing the request's approvals and link until a later
one succeeds. While open for the same wallet, the widget lists its requests from
Yield every 30 seconds, or every 3 seconds for the first minute the transaction
steps wait for one. While there are none it slows down, to once every 5 minutes.
It then looks up each request, waiting longer after `not_found` or a failed
lookup, up to 2 minutes. It pauses while its page is hidden and checks at once
when the page shows again. Passing a new `provider` object for the same wallet,
for example on each render, changes none of this: the next check uses the new
object, and an answer the previous one still gives counts.
When nobody has it open, Yield learns the outcome the next time
someone does. To update Yield without the widget, report the outcome yourself
with `PUT /v1/external-transactions/:externalId/outcome`
(`{ status: "BROADCASTED", hash }` or an unsuccessful status). It answers 404
until the widget registered the ID; retry later.

### Live updates and browser hosts

Changes to `currentChain`, `currentAddress`, `supportedChainIds`, and provider
callbacks are consumed live. In React, pass updated props without changing the
component's `key`. In Angular or another non-React host, use the browser
renderer and call `rerender` when the wallet changes:

```ts
import "@stakekit/widget/style.css";
import {
  renderSKWidget,
  type BundledSKWidgetProps,
} from "@stakekit/widget/bundle";

type ExternalProvider = NonNullable<BundledSKWidgetProps["externalProviders"]>;

export function mountExternalWallet(
  container: Element,
  apiKey: string,
  externalProviders: ExternalProvider
) {
  const props = {
    apiKey,
    borrowEnabled: false,
    externalProviders,
  } satisfies BundledSKWidgetProps;
  const widget = renderSKWidget({ ...props, container });

  return {
    update(nextProvider: ExternalProvider) {
      widget.rerender({ ...props, externalProviders: nextProvider });
    },
    unmount: widget.unmount,
  };
}
```

Call the returned `update` method with a new provider snapshot on host wallet
changes, and call `unmount` when the host component is destroyed.
`rerender` replaces the widget props; it does not merge a partial update.
Preserve the API key and any other settings on every call.

Keep `externalProviders` present while the host wallet is disconnected. Set
`currentAddress` to `""`, not `null` or `undefined`. Restoring the address
reconnects the provider. Do not remove the provider or remount just to report
an account change.

Deferred signing and transaction operations use the current provider callbacks
when execution starts. Updating an adapter does not cancel an operation that
has already started.

### Chain selection

- `currentChain` is the host wallet's actual chain, including on initial
  connection. If omitted, the widget uses the first supported configured chain.
  Pass it explicitly rather than relying on chain ordering.
- `supportedChainIds` filters the chains the adapter supports. Omitting it
  allows all chains in the widget's configured topology. It does not add chains
  to that topology.
- An explicit `[]`, or a list with no chains in the configured topology, is an
  error at initialization and on live updates. It does not mean disconnected.
  An invalid live list fails the wallet runtime. Remount with valid
  configuration to recover.
- A `currentChain` outside the allowed chains is unsupported. The widget
  preserves the host's chain identity but disables signing and transactions.
  Update the host chain or the supported list to restore a usable connection.

Use the exported `EvmChainIds`, `MiscChainIds`, and `SubstrateChainIds`
constants. `SupportedSKChainIds` is a union of supported numeric IDs, not an
arbitrary `number`. Validate IDs from your wallet SDK before passing them to
the widget rather than casting unknown values to this type.

Remount when changing provider presence, connector mode, or the configured
wallet topology. Ordinary account, chain, supported-list, and callback updates
do not need a remount. Unmount the previous instance before mounting another.

### Borrow support

For staking without Borrow, use `SKWallet` and `borrowEnabled: false`.
The Borrow callbacks are not required.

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
manageable in either mode. Live updates switch the listed catalog without a
remount.

### Zama confidential vaults

Zama deposits need the optional `signZamaPermit(typedData, meta)` callback on
`SKWallet` (and therefore on `SKBorrowWallet`). It signs the EIP-712 permit
that reveals confidential balances and resolves with an `SKZamaPermitResult`.
Without it, the widget blocks Zama deposits, because the balance could not be
revealed to withdraw.

Zama encryption runs in a Web Worker. Hosts built with webpack, Turbopack or
Vite copy its script from `dist` automatically, and the widget starts it from
that copy after a same-origin `HEAD` request finds it (`connect-src 'self'`).
Otherwise, for example in Angular, with a CDN-hosted bundle or a cross-origin
Next.js `assetPrefix`, it starts a copy inlined into a lazy chunk from a `blob:`
URL, which needs `worker-src blob:` (or `data:`). If neither works, encryption
runs on the page's main thread.

## Styling

Import `@stakekit/widget/style.css` once. Theme the widget with `appearance`;
every value is a CSS value, and changes apply to a mounted widget without a
remount:

```tsx
import { type SKAppearance, SKApp } from "@stakekit/widget";

const appearance: SKAppearance = {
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
};

<SKApp apiKey="your-api-key" appearance={appearance} />;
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
figures too. An invalid value is dropped with a warning; the rest of the
configuration still applies.

### Legacy `theme`

`theme`, `lightTheme` and `darkTheme` are deprecated and will be removed in the
next major version. Until then the widget maps a legacy theme onto
`appearance`: an unchanged `lightTheme` or `darkTheme` gives the light or dark
default, customized values that have a Color Role or setting carry over, and
`appearance` wins key by key when both are passed. The widget logs a warning
once per legacy key that no longer applies, naming it.

## Upgrading

### External Transaction Requests

External providers can implement `getTransactionStatus(externalId)` and
resolve `sendTransaction` with `{ type: "pending", externalId }` when
`txMeta.externalRequest` is `true`; see
[External Transaction Requests](#external-transaction-requests). Wallets
without `getTransactionStatus` need no changes. If your code switches
exhaustively over `SKTransactionResult`, handle the new `pending` member. Pass
`onExternalRequestUntracked` to learn of a request your wallet holds that
Yield refused to track.

Once the host wallet holds a request for a stake, withdrawal or claim, Back
leaves for the page the user started from instead of Review, so they can't
send it a second time by mistake. Back is unchanged for other wallets.

### Help dialogs and in-text links

No API changes. Hosts will notice:

- An open `HelpModal` placed among `SKApp` children no longer adds a gap to
  the host's flex or grid layout, so host content beside its trigger stays put.
- The help dialogs lead with their message and name where each action goes
  ("Read the FAQ", "Message us on X"); they open focused on the dialog, so no
  focus ring shows on the close button. The geo-block notice names the
  country in its title and closes with "Got it".
- Dialog descriptions (`Modal`, `AlertDialog`) use the default text color
  instead of the muted one.
- Links inside text are underlined and wrap with their sentence.
- `helpModalOpened` reports "Need help?" for the get-in-touch dialog, which
  was "Need help or have a questions?".

### Design System release

The widget now renders every screen with one Design System. Hosts that only
pass `appearance` and `layout` need no changes. Otherwise:

**Deprecated options.** `theme`, `lightTheme`, `darkTheme` and
`dashboardVariant` still work and are removed in the next major version:

| Before               | After                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `theme={lightTheme}` | `appearance={{ colorScheme: "light" }}` (the default)                                                      |
| `theme={darkTheme}`  | `appearance={{ colorScheme: "dark" }}`                                                                     |
| a customized `theme` | `appearance.colors.light` / `.dark` by Color Role, plus `radius`, `controlHeight`, `font` and `fontWeight` |
| `dashboardVariant`   | `layout: "dashboard"`                                                                                      |

See [Legacy `theme`](#legacy-theme) for how a customized theme carries over.

**Precedence.** `appearance` (and a mapped legacy `theme`) now wins over the
Appearance Preset of your Host Profile, key by key. Before, the host variant's
overrides won over the host's theme.

**Visual changes.**

- The default dark accent is blue (`#4C62FF`) instead of lavender.
- The Finery light accent is darkened to `#119A88`, so selected controls keep
  3:1 contrast on every surface.
- Porto and Finery dark (and Finery light) draw dark text on the accent
  (`onAccent`), because their accents are too light for white text.
- Type sizes are in px and no longer scale with the host page's root font size.
- The terms of service dialog requires ticking a checkbox before accepting.
- Leave Confirmation's primary action is Leave, shown as a danger action; Stay
  is the secondary one.
- The wallet account surface is still a dialog.

**Styling hooks.** The legacy `--sk-*` CSS custom properties are removed. The
widget's new custom properties have different names and are not a host
contract: theme the widget through `appearance`, not CSS variables. Undocumented
`data-rk` attributes are removed; the remaining ones, listed in
[`src/ui/host-hook.ts`](packages/widget/src/ui/host-hook.ts), are the only
`data-rk` values the widget renders.

## Development

This repository uses the pnpm version pinned by mise:

```sh
mise exec -- pnpm install
mise exec -- pnpm dev
```

`pnpm dev` serves the playground (`packages/widget/playground`), which is also
the page `build:website` produces for preview deployments. It mounts the widget
the way a host does, against the real API. Its **Playground** panel sets
widget props and the wallet mode. **Apply** writes them to the page link and
reloads the page, so the link reproduces the setup. API key and URL overrides
stay in the browser's localStorage; the defaults come from `VITE_API_KEY`,
`VITE_API_URL`, `VITE_YIELDS_API_URL` and `VITE_BORROW_API_URL` (see
`packages/widget/.env.example`).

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
