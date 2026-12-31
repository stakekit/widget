# Connect a host-managed wallet

Use `externalProviders` when your app owns the connection, account and chain.
The widget calls your `SKWallet` adapter to switch networks, sign messages and
submit transactions. A raw EIP-1193 provider or wallet SDK client is not an
adapter. For the widget's own picker, omit `externalProviders` and configure
[`walletPolicy`](configuration.md#properties-and-attributes) instead.

The adapter comes in two types. This page describes `type: "generic"`, except
for [`type: "raw"`](#raw-external-provider), which hands your app each
transaction exactly as the Yield API returned it.

```ts
import "@stakekit/widget/define";
import { EvmChainIds, type SKWallet } from "@stakekit/widget";

export function mountWithHostWallet(
  container: Element,
  apiKey: string,
  wallet: SKWallet,
  address: string,
  chainId: number
) {
  const widget = document.createElement("yield-widget");
  widget.config = {
    apiKey,
    externalProviders: {
      type: "generic",
      provider: wallet,
      currentAddress: address,
      currentChain: chainId,
      supportedChainIds: [EvmChainIds.Arbitrum, EvmChainIds.Polygon],
    },
  };
  container.append(widget);
  return widget;
}
```

Use chains enabled for your project. Don't combine an external provider with
`institutionalWallets: true` or `variant: "finery"`. Avoid carrying over a
picker allowlist that filters out the host connector. The
[plain HTML example](../packages/examples/with-html/src/main.ts) shows how to
feed a chain switch back into the element using a read-only demo wallet.

## Account and chain changes

Supply the provider in the first valid configuration. Adding or removing it
later reports `yield-config-error` and keeps the previous provider setting.
To disconnect, keep the provider and set `currentAddress: ""`. Set a real
address to reconnect. Don't use `null` or `undefined` for the address.

Replace `widget.externalProviders` with a new, complete snapshot whenever
`currentAddress`, `currentChain`, `supportedChainIds` or callbacks change.
These changes apply live, even when another setting in the same update is
invalid. A snapshot that is invalid itself, for example without a required
callback, disconnects the last account unless its address and chain are the
same. `initToken` is read only at mount, and only without a
[`token` URL parameter](configuration.md#url-parameters).

- Pass the actual `currentChain` as an integer, including an unknown ID. If omitted,
  the widget uses the first supported configured chain. On an unsupported
  network it shows the account but asks for no signature.
- The widget offers a host wallet only networks it can hand over as an `SKTx`:
  every EVM network, Solana, TON, Tron and Bittensor. It never offers Cosmos,
  Stellar, Cardano, NEAR, Tezos or Polkadot, even when enabled for the project.
- Omitting `supportedChainIds` allows all those that are configured. A list
  narrows that set, never expands it. Other IDs are dropped with a warning. A
  list leaving no supported chain, including `[]`, reports `yield-config-error`
  **and applies the new wallet** rather than retaining the old account. If
  none of the supported chains are enabled for the project, the wallet also
  cannot sign. Supply a list with an enabled chain to recover.
- **Switch network** calls `switchChain(chainId)` for an allowed chain. Resolve
  the promise only after the switch succeeds; reject it on failure. Publish
  the new `currentChain` too. Until the host changes account or reports a
  different chain than before the switch, the widget uses the successful
  switch's chain. The IDs it can request are all of `EvmChainIds`,
  `MiscChainIds.Solana`, `MiscChainIds.Ton`, `MiscChainIds.Tron` and
  `SubstrateChainIds.Bittensor`.

Before each signing request the widget checks the current account and allowed
network against the request. It uses the latest callbacks when starting the
operation. Changing the adapter doesn't cancel an operation already started.

## Signing and broadcasting

Implement `signMessage(message)` and `sendTransaction(tx, txMeta)` alongside
`switchChain`. Narrow `SKTx` by `tx.type` before converting it for your SDK.
EVM transactions have no `nonce`; the host selects it. `SKTxMeta` includes
`txId` and `providersDetails` for the signing screen. `txId` is Yield's
transaction ID. The widget generates its own for the Zama approvals and
conversions it builds, one for each send. It stays the same while the send's
outcome is open and after the user declined it. It is new once that send
reverted, was dropped, approved too little or is needed again, or when the user
starts over: send that one, even if the transaction looks the same.
`actionType` can be `"unknown"`, for an action type the Yield API added after
your widget version.

| Outcome                                      | Resolve the signing or transaction callback with                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Signed a message                             | `{ type: "success", signature }`                                                                                 |
| Broadcast a transaction                      | `{ type: "success", txHash }` as soon as it is broadcast; don't wait for confirmation.                           |
| User declined before signing or broadcasting | `{ type: "cancelled" }` so the user can retry without a failure.                                                 |
| Failed before broadcast                      | `{ type: "error", error }` with a user-facing message.                                                           |
| Failed after broadcast                       | `{ type: "error", error, txHash }` so the widget tracks the transaction instead of asking for another signature. |
| Accepted for later broadcast                 | Only when `txMeta.externalRequest` is true: [return a pending request](#external-transaction-requests).          |

**Always return the hash after broadcast**, even if the user left the steps.
While mounted, the widget still registers it. Omitting the hash can let the
user sign and send the transaction twice. A rejected promise is a failure
without a hash, not a cancellation. Convert a user decline from your SDK into
the `cancelled` result. Error messages may be shown to the user.

The widget handles results that don't match the table like this:

- **A bare string** from `sendTransaction` or `sendBorrowTransaction` triggers
  `yield-config-error`, but the widget follows it as the hash. From
  `signMessage` it triggers the event and fails the call. From `signTypedData`
  or `signZamaPermit` it only fails the call.
- **Any other send result the widget can't read** has an unknown outcome, as the
  transaction may have been sent. Examples are `success` without a hash, or
  `pending` when `txMeta.externalRequest` isn't true. The user is told to check
  the wallet's history and can't retry. While it is mounted, the widget never
  asks your wallet for that transaction again.
- **An `error` without `txHash`** always counts as not sent, even if the rest
  can't be read. The user can retry.

### When the user leaves an open request

A transaction counts as sent from the moment the widget calls your wallet. The
steps then offer **Leave** instead of **Cancel**, and leaving doesn't end the
request. Within one widget instance, what follows depends on where the user
goes next:

- **Review:** leaving returns to the page the user started from, not to Review.
  Starting over creates another action with new `txId`s, so the widget calls
  your wallet for it even while the first request is open. Only the Zama
  approvals and conversions the widget builds return to Review. Confirming
  there waits for the open request.
- **Activity:** when Activity offers **Continue** for the action, continuing it
  waits for the open request and doesn't call your wallet again.

A retry after a decline, refusal or dropped transaction can call the wallet
again. The widget checks a continued or later step against Yield before
requesting another signature.

## External Transaction Requests

For approvals that outlive the page, implement the optional read-only
`getTransactionStatus(externalId)` callback. Only then, and only for a Yield
transaction recorded by the API, can `sendTransaction` receive
`txMeta.externalRequest: true` and resolve with a pending request:

```ts
return { type: "pending", externalId: "workspace:request-28" };
```

All other calls require an immediate result. Borrow, message signing and the
widget's direct transactions (including Zama approvals and conversions) never
accept `pending`.

Use a permanent, non-secret ID, 1–255 characters, unique within the Yield
project. **Deduplicate by `txMeta.txId`**, including concurrent calls from
other tabs or devices. Repeated calls for that transaction must return the
same request ID.

The widget registers the ID immediately and retries registration with that
same ID, not a new wallet request. If the user leaves while Yield can't be
reached, it keeps retrying for as long as it stays mounted. Until Yield acknowledges it, the widget
asks for confirmation before leaving the steps. Closing the page before the
acknowledgement can lose the request. Afterwards an authorized user with the
same wallet can resume on another device.

If Yield refuses the ID, for example because another transaction uses it, the
widget dispatches `yield-external-request-untracked` with
`{ externalId, transactionId, status }`, where `status` is 409 or 412, at the
first refusal and once per request.
Yield doesn't track that request: cancel it in your wallet, or keep the IDs for
support. No event is sent when the widget can't tell whether Yield registered
the ID, for example offline.

Resolve `getTransactionStatus` with an `SKTransactionStatus` object, using
`status` rather than the signing callback's `type`:

| `status`                                     | Other fields and meaning                                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `pending`, `approved`                        | Not broadcast yet. Optional `approvals: { received, required }` (whole counts, `received >= 0`, `required >= 1`) and an HTTP(S) `url`. |
| `broadcast`                                  | Required `txHash`. The widget submits it to Yield for on-chain tracking.                                                               |
| `rejected`, `cancelled`, `failed`, `expired` | Definitive unsuccessful outcome. The widget reports it to Yield.                                                                       |
| `not_found`                                  | Not visible to this user. Keep waiting.                                                                                                |

Approval is not broadcast. A rejected lookup or malformed result is temporary,
not permission to send again. After a rejected lookup the widget stops showing
the request's approvals and link until a later one succeeds.

While open for the wallet, the widget lists its requests from Yield every
30 seconds, or every 3 seconds for the first minute the steps wait for one.
While there are none it slows down, to once every 5 minutes. It then calls
`getTransactionStatus` for each request, waiting longer after `not_found` or a
failed lookup, up to 2 minutes. It pauses while the page is hidden and checks
when it becomes visible. A new `provider` object for the same wallet, for
example on each render, doesn't restart this: the next check uses it.

If the widget isn't open, Yield learns the outcome when someone reopens it.
You can also report it directly with
`PUT /v1/external-transactions/:externalId/outcome` using
`{ status: "BROADCASTED", hash }` or an unsuccessful status. A 404 before
registration means you should retry later.

## Borrow

For staking alone, `SKWallet` is sufficient. For Borrow set `layout: "dashboard"`,
keep `yieldGrouping: "category"` (the dashboard default), set
`borrowEnabled: true` and supply an `SKBorrowWallet`. The widget checks both
additional callbacks during configuration:

- `sendBorrowTransaction(tx, txMeta)` takes `SKBorrowTx` and `SKBorrowTxMeta`
  and returns `SKBorrowTxResult`.
- `signTypedData(typedData, txMeta)` signs an `SKEip712TypedData` authorization
  with the same metadata and returns `SKBorrowSignatureResult`.

Use the same immediate result shapes as [signing and broadcasting](#signing-and-broadcasting).
The EVM payload preserves `"0x0"` (legacy, `gasPrice`) or `"0x2"` (EIP-1559,
`maxFeePerGas` and `maxPriorityFeePerGas`). Estimate fees when not quoted.
`txMeta.txType` can be `"unknown"` for a new API action type; validate the
transaction payload as usual rather than relying on that label.

## Zama confidential vaults

Zama deposits require `signZamaPermit(typedData, meta)` on `SKWallet` or
`SKBorrowWallet`. It signs the EIP-712 permit to reveal confidential balances
and returns `SKZamaPermitResult`. Without it the widget blocks deposits because
the user couldn't reveal their balance to withdraw. Zama accepts only a
signature by the account's own key, so the widget also blocks deposits from a
contract account such as a Safe. An EIP-7702 delegated account can deposit.

Webpack, Turbopack and Vite copy the encryption worker from `dist`. The widget
checks for a same-origin copy with `HEAD` (`connect-src 'self'`). Otherwise,
for example with Angular, a CDN or a cross-origin Next.js `assetPrefix`, it
tries an inlined worker (`worker-src blob:` or `data:`). If neither works,
encryption runs on the main thread. It always compiles WebAssembly, which a
`script-src` policy must allow with `'wasm-unsafe-eval'`.

## Raw External Provider

Set `type: "raw"` and supply an `SKRawWallet` when your app builds and signs
each network's transactions itself. Choose it over `generic` when:

- you must sign exactly what the API built. `SKTx` is converted for common
  wallet SDKs and can lose details such as a zero EVM priority fee or a TON
  message's bounce flag; or
- you support networks `generic` never offers: Cosmos, Stellar, Cardano, NEAR,
  Tezos or Polkadot.

In return your app decodes every network's payload, and follows any change the
API makes to it.

```ts
import type { SKRawExternalProviders, SKRawWallet } from "@stakekit/widget";

const wallet: SKRawWallet = {
  switchNetwork: async (network) => {
    await myWallet.selectAccountOn(network);
    // Publish the new currentNetwork and currentAddress before resolving.
  },
  sendTransaction: async ({ network, unsignedTransaction }, txMeta) => {
    // Your wallet can have moved on since you published `currentAddress`.
    if (myWallet.addressOn(network) !== txMeta.address) {
      return { type: "error", error: "Switch back to the account you chose." };
    }
    // Asked before, maybe before a reload: answer as you did, never ask twice.
    const recorded = await myRecords.resultOf(txMeta.txId);
    if (recorded) return recorded;
    if (!myWallet.canSign(network)) {
      return {
        type: "unsupported",
        message: "Update your wallet to continue.",
      };
    }
    // Until it answers, a reload leaves the outcome unknown.
    await myRecords.save(txMeta.txId, { type: "unknown" });
    try {
      const txHash = await myWallet.signAndSend(network, unsignedTransaction);
      const result = { type: "success", txHash } as const;
      await myRecords.save(txMeta.txId, result);
      return result;
    } catch (error) {
      if (!myWallet.isUserDecline(error)) return { type: "unknown" };
      // Nothing was sent: the same transaction may be asked for again.
      await myRecords.remove(txMeta.txId);
      return { type: "cancelled" };
    }
  },
  connect: () => myWallet.chooseAccount(),
};

widget.externalProviders = {
  type: "raw",
  provider: wallet,
  currentAddress: "cosmos1…",
  currentNetwork: "cosmos",
  supportedNetworks: ["cosmos", "ethereum"],
  publicKeys: { cosmosPubKey },
} satisfies SKRawExternalProviders;
```

`unsignedTransaction` is the API's string for `network`, never parsed or
encoded again. `myWallet` and `myRecords` stand for your own code.

**Remember each `txMeta.txId` across reloads and never ask the user to sign the
same one twice**, unless you know that nothing was sent. The widget forgets
unanswered requests when the page closes, and the user can continue the same
transaction from Activity.

### Raw account and networks

Presence, disconnecting and snapshots work as in
[account and chain changes](#account-and-chain-changes), with these
differences:

- Keep the `type` you mounted with. To change it, replace the element: some
  wallet setup is fixed when the widget mounts.
- Networks are `SKNetwork` names, not chain IDs. Omit `supportedNetworks` to
  allow every network the widget has a wallet network for and your project
  enables. Unknown names are dropped with `yield-config-warning`. A list that
  leaves none reports `yield-config-error` and applies the new wallet.
- `switchNetwork(network)` may bring another account, also between EVM
  networks. Publish `currentNetwork` and `currentAddress` in one snapshot, then
  resolve. When you report `currentNetwork`, the widget stays on the previous
  network until you publish the new one. If you never report it, publish the
  new address before you resolve: the widget then takes the switch as done.
  Reject the promise when the switch failed.
- The widget sends no `yield-chain-state` event, and the element's
  `switchChain` method doesn't apply: these networks have no public chain ID.
- `publicKeys.cosmosPubKey` belongs to `currentAddress`. The API needs it on
  Cosmos networks. Replace or remove it in the same snapshot as the address.
- `connect()` is optional. With it, the connect buttons ask your app for an
  account, and so do the header's account and network controls while connected.
  Publish the chosen account. The widget ignores a rejected promise, so show
  your own error. It isn't called again until the promise settles, so settle it
  when the user closes the choice too. Without it, a disconnected user gets no
  connect button.

### Raw transaction results

| Outcome                     | Resolve `sendTransaction` with      | What the user can do                              |
| --------------------------- | ----------------------------------- | ------------------------------------------------- |
| Broadcast                   | `{ type: "success", txHash }`       | Follow the transaction.                           |
| Declined, nothing broadcast | `{ type: "cancelled" }`             | Try again.                                        |
| Failed before broadcast     | `{ type: "error", error }`          | Read `error` and try again.                       |
| Failed after broadcast      | `{ type: "error", error, txHash }`  | Follow the transaction. It is never signed again. |
| Can never be signed         | `{ type: "unsupported", message? }` | Read `message`. No retry.                         |
| May have been broadcast     | `{ type: "unknown" }`               | Check their history, then start again. No retry.  |

**A rejected `sendTransaction` promise means `unknown`**, unlike with `generic`:
the transaction may have been broadcast. Resolve with `cancelled` or `error`
when you know that nothing was sent. Results of another shape are read as for
`generic`: an `error` without `txHash` counts as not sent, a bare string is
followed as the hash, and anything else is `unknown`.

Always settle the promise. The user can leave the steps while you are being
asked, but can't confirm another action for that account until you answer.
Continuing an earlier action from Activity isn't held back, so a second request
can arrive meanwhile. If
the transaction was, or may have been, sent, the widget then leaves any review
that is open for the account.

`signMessage(message)` is optional and returns the same results as for
`generic`. Nothing is broadcast, so a rejected promise can be retried. Without
the callback, a step that is a message is `unsupported`.

### Choosing which yields can be entered

`enterableYieldIds` lists the yields the user may enter. Omit it for every
yield the API opens. Other yields, and tokens with no listed yield, are left
out of Earn and can't be topped up. Positions, exits, pending actions and
activity stay available. A link with only the `yieldId` of an unlisted yield
opens the position the user holds in it, or else Earn. A changed list applies
live, also to a deposit under review.

### What raw does not support

Borrow with `raw` is a configuration error. Zama deposits are blocked, as they
need a permit the raw contract has no callback for. External Transaction
Requests are never offered: resolve with a hash once broadcast.

## Wallet dialogs

Wallet SDKs such as WalletConnect/AppKit and TON Connect can open dialogs in
the page body, outside the widget. A host modal can block focus or presses
there. Use a non-modal container or connect the wallet yourself through
`externalProviders` so the widget doesn't open an SDK dialog.

If the widget connects the wallet, also check these:

- **Your own AppKit.** A page has one AppKit dialog. If your AppKit loaded
  first, the widget can't show its pairing there. Its wallet picker then shows
  the WalletConnect link for the user to copy into their wallet. So does a
  network switch that needs a new WalletConnect pairing.
- **Content Security Policy.** The widget itself needs no permission for inline
  styles. The dialogs do: AppKit, TON Connect and Tron Ledger's SDK add
  `<style>` elements to the page, which needs `'unsafe-inline'` in
  `style-src-elem` (or `style-src`). AppKit's SVGs and some of its elements also
  have `style` attributes, which `style-src-attr` covers.
