# Wallet handling

The Wallet Runtime owns the Widget Instance's connections, accounts, network
choices and signing. `WalletService` exposes Wallet State and operations;
callers don't construct a wagmi configuration or choose who signs.

## What lives how long

**One Widget Instance.** Wallet Bootstrap captures Wallet Topology once: the
project's Enabled Wallet Networks, Connector Mode and rules for building
connectors. A Wallet Bootstrap that failed captured none: the unavailable
notice offers to run it again, and the end of maintenance runs it again by
itself, each time in a new Scope. Wallet Policy can still change which
wallets the picker shows and in what order. The runtime becomes available
once restoring a wallet has finished or run out of time ([After a page
reload](#after-a-page-reload)). What the start then asks the wallet for,
connecting a wallet app's own wallet or switching to a link's network, runs
in the runtime's Scope and holds up nothing: the pages work with the wallet
as it is until it answers. It derives Wallet State from wagmi and the family
adapters.

Creating the wagmi configuration starts connector setup. The wallet module
registers its release in the same Scope **at acquisition**, before provider
discovery or observation. Even if observation fails and `WalletService` never
becomes available, closing the Scope releases the instance's connector
listeners and clears wagmi's retained connector references. Removing the
element ends its observations and attempts; it is not logout.

**One browser page.** Only one Widget Instance can run at a time. Successive
instances reuse WalletConnect clients that live until page unload:

- Non-EVM families share one `SignClient`. The WalletConnect Protocol Client
  loads it on demand for a new connection or to restore a previous approval.
  Each instance owns its own session listeners.
- EVM uses wagmi's WalletConnect connector logic over a shared
  `EthereumProvider` per configuration (storage prefix, project, metadata,
  chains and RPC URLs).
- WalletConnect Presentation uses AppKit to display pairing links. AppKit
  has its own inert provider and never owns a wallet session.

A failed client initialization can be retried on the next request. Releasing
an instance neither destroys these clients nor disconnects their sessions.
See [ADR 0001](adr/0001-one-widget-instance-per-browser-document.md),
[ADR 0004](adr/0004-widget-configuration-is-live-wallet-topology-is-fixed.md)
and [ADR 0010](adr/0010-widget-owns-the-walletconnect-protocol.md).

**One dialog opening.** Wallet dialogs use the Design System's `Modal` in
the shadow root. They restore focus to the opener and step aside for AppKit,
TonConnect or Leave Confirmation. Dismissing the connect picker ends its
attempt. A late wallet response cannot close a new opening or report an
error in it.

## Main flows

### Opening the picker and connecting an extension

The picker groups wallets by family, then by "Installed" and catalogue
groups. It passes the chosen connector and the host's optional `initialChain`
to the Wallet Runtime. The runtime checks the connector's own network list
when it supplies one, otherwise the enabled EVM chains. If the preference is
absent or unsupported, the connector chooses its default.

```mermaid
sequenceDiagram
  actor U as User
  participant P as connect-dialog
  participant WS as WalletService
  participant F as Family connector
  participant X as Extension

  Note over WS,F: After bootstrap, WalletService runs every Injected detect in the background and caches the result per wallet.
  U->>P: Connect Wallet
  P->>WS: detectAvailability (re-check in background)
  WS-->>P: rows from cached results (Checking where none yet)
  U->>P: choose family, then wallet
  P->>WS: connect with connector and host preference
  WS->>F: request initialChain only if supported
  F->>X: request accounts
  alt extension gone
    F-->>WS: WalletNotAvailableError
    WS-->>P: "wallet not available"
  else approved
    X-->>F: accounts
    F-->>WS: connected
    WS-->>P: Wallet State: connected, dialog closes
  end
```

### Connecting over WalletConnect (non-EVM)

```mermaid
sequenceDiagram
  actor U as User
  participant F as Family WC adapter
  participant PR as WalletConnectProtocol
  participant WP as WalletConnectPresentation
  participant AK as AppKit
  participant W as Mobile wallet

  U->>F: choose WalletConnect
  F->>PR: sessions(namespace)
  alt live session exists
    PR-->>F: session (no QR)
  else
    F->>PR: connect(proposal)
    PR->>WP: pairing URI
    WP->>AK: open QR / wallet list (picker suspended)
    U->>W: scan or open deep link
    W-->>PR: approve session
    PR-->>F: session for this namespace
    WP->>AK: close (picker resumes)
  end
  Note over U,AK: Closing AppKit cancels the attempt; retrying resumes the same pending proposal.
  W-->>PR: accountsChanged / session_update
  PR-->>F: the session's accounts now
  F-->>F: emit wagmi change
  W-->>PR: session_delete / session_expire
  PR-->>F: ended
  F-->>F: emit wagmi disconnect
```

### After a page reload

The Widget holds one connection at a time: connecting another wallet replaces
it, and only the wallet used last (`recentConnectorId`) is restored. When
none is known, or the widget no longer offers it, wallet bootstrap asks every
connector at once (`WagmiOperations.restore`) and keeps the first to connect,
which is then the wallet used last. It waits five seconds at most: a wallet
that answers later still connects, unless the user connected or disconnected
a wallet meanwhile. In a wallet app or a Safe the start then connects that
app's own wallet, and of the two the first to connect is kept. Each connector answers `isAuthorized` from its own state:
extensions from the injected provider, WalletConnect families from
`WalletConnectProtocol.sessions(namespace)` (a live, unexpired session the
widget approved for that namespace, holding the stored account). Explicit
disconnects, and replacing a wallet with another, leave a marker
(`<connector id>.disconnected`, and the families' own) that stops restoration
until the user connects the wallet again. The user's Disconnect also sets
`loggedOut`: until they connect a wallet, no page load restores or connects
one by itself, whatever the extensions approved. Ledger Live, a Safe and the
host's External Provider, which the user cannot disconnect here, are never
marked and still connect. Restoring never shows a QR.

A start loads the enabled families' SDKs together. WalletConnect's and
Coinbase's wait until a wallet needs them: `isAuthorized` answers from storage
while there is nothing to restore (no session hint for the non-EVM families, no
`walletConnect.requestedChains` for EVM WalletConnect, another
`recentConnectorId` for Coinbase), and choosing the wallet in the picker loads
its SDK.

Cosmos connectors restore the chain they last connected on: extensions save it
in wagmi storage and enable it again without suggesting a chain; WalletConnect
reuses any live Cosmos session holding a chain's account before proposing.

### Following the wallet

A connector reports what the user does in the wallet: another account
becomes a wagmi `change`, no shared account or an ended session a wagmi
`disconnect`. Wallet State follows, and a flow the account owned ends.

| Family    | Account change                                   | Disconnect in the wallet                    |
| --------- | ------------------------------------------------ | ------------------------------------------- |
| EVM       | yes                                              | yes                                         |
| Solana    | yes; an account the site may not see disconnects | yes                                         |
| Tron      | TronLink, WalletConnect                          | TronLink, WalletConnect                     |
| Substrate | yes                                              | yes, once it shares no account              |
| Cosmos    | yes                                              | WalletConnect; Keplr and Leap send no event |
| TON       | no: a session holds one account                  | yes                                         |
| Stellar   | WalletConnect                                    | WalletConnect                               |

Safe, Ledger Live, Cardano extensions, Bitget and Ledger on Tron, and the
Stellar extensions send no such event. A WalletConnect account learned from
`accountsChanged` lasts until the page reloads; the stored session then
decides again.

### Choosing a network

The Wallet Runtime supplies the current wallet's network and account choices.
Pickers filter, order and display them. To select a network, callers pass
`WalletService.selectNetwork` the chain ID and the intent (`Host`, `Picker`
or `Recovery`), not instructions to switch or add a Ledger account.

- **Host switch.** The element emits `yield-chain-state` with `selectedChainId`
  and `chainIds` only while a wallet that can switch is connected. Zerion
  can supply a `chain-picker` slot in place of the built-in control.
  `element.switchChain(chainId)` requests a switch only, never a Ledger
  account. An ID outside the advertised list produces `yield-config-warning`;
  a wallet declining the switch leaves the selection unchanged.
- **Interactive selection.** The header dialog and in-page pickers share
  `WalletChainSelection`. A connected Ledger Live wallet can request an
  account for a network it hasn't added. A wallet on an unsupported network
  can still switch back through its connector, but cannot add an account.
  Only one selection runs at a time. Pending and failed selections belong
  to the current wallet and clear when the initiating dialog or surface
  closes. The chosen row shows progress immediately and asks for wallet
  confirmation after 400 ms. The header picker closes when the wallet
  reports the requested network. If switching fails, select the row again
  to retry.
- **Unsupported network.** A wallet on a network the project doesn't enable
  stays connected. The header keeps its account control and shows an
  "Unsupported network" control that opens the network picker, with
  Disconnect for a wallet the user can disconnect from the Widget. Earn's
  main button, Manage and Activity offer the same way back:
  `walletNetworkRecovery` decides between a switch, networks to choose in
  the wallet, and no supported network. Settings that hide the header's
  controls still hide them here, so Earn's button remains the way back.
  A wallet with no supported network gets Disconnect on these pages too,
  where the user can disconnect it from the Widget.
  Choosing the connected wallet again in the wallet picker counts as
  connected, and opens the network picker if its network is unsupported.
- **Borrow recovery.** Borrow narrows the choices to Borrow Networks and
  puts `initialChain` first if eligible. With one switchable network, the
  button requests it directly; with several, it opens a picker. Both use
  the same scoped selection feedback as the header dialog. If switching
  is manual, Borrow names the networks to choose in the wallet. If no
  connection remains, it offers Connect. If the wallet supports no Borrow
  Network, it reports that none is available.

### EVM RPC and signing

For reads, `WalletService.getEvmChain` supplies configured chain metadata
and `getEvmClient` supplies the RPC client for that chain. Neither depends
on the connected account. For example, Zama uses the configured transport,
not the wallet's signer, for RPC access.

For signing, the runtime checks the expected Wallet Scope Owner against
the connected network and account. A started command keeps its captured
Wallet Command Context even if Wallet State changes.

Every connector the widget builds carries its own Wallet Signer
(`adapters/wallet-signer.ts`), or none when wagmi signs for it. The router
looks the signer up on the connected connector and falls back to wagmi on EVM
networks; a method the signer lacks is a capability the wallet lacks. A
wallet can move to another account a moment before Wallet State does, so a
signer whose wallet reports its account compares it with the command's owner
right before asking the wallet, and refuses a mismatch. For an
External Provider it also compares the host's current and supported chains with
the owner's network. A switch the widget asked for counts as the host's chain
until the host reports another one than before it, or another account.

Each family's adapter turns its wallets' own way of declining into EIP-1193's
rejection where it calls them, so the shared check knows only the codes 4001
and 5000. Many wallets send only words such as "User
rejected", so EVM, WalletConnect and the Solana, Tron, Cosmos and Substrate
extensions read those too; elsewhere the same words can name a failure. A declined request is a Cancelled Wallet Request and leaves the
wallet connected. The same connector value carries the release of its wallet
listeners, which runs when the Widget Instance ends.

A Solana wallet that broadcasts itself (Phantom, Trust, most Wallet Standard
extensions) answers with the hash. One that only signs, WalletConnect
included, answers with the signed transaction and the API broadcasts it; the
Widget sends nothing through its own Solana RPC.

A Safe transaction waits for the Safe's owners, often longer than the user
stays. Its signer keeps each proposal for the Widget Instance's life, by
transaction id: signing the same transaction again waits for that proposal
instead of making another, and a status that cannot be read counts as pending.
A proposal the Safe reports as failed or cancelled is replaced only when the
user confirms again; Retry repeats the failure. `execution` on a
`signTransaction` input tells the two apart and never reaches a host.

### External Transaction Requests

A host's External Provider may accept a transaction and broadcast it later
([ADR 0017](adr/0017-external-transaction-requests.md)). The Transaction
Workflow opts in per call with `externalRequest: true` on a `yield`
`signTransaction` input, only for a transaction Yield records. The External
Provider passes the host `txMeta.externalRequest: true` only when that call
opted in and the live host wallet implements `getTransactionStatus`; every
other call, a Direct Transaction or Borrow included, sends `txMeta`
unchanged and treats a `pending` result as invalid. An accepted request comes
back as `{ externalId }` instead of a broadcast hash.

The External Requests service (`services/external-requests`) reconciles
accepted requests while their wallet is connected; the
`PendingExternalRequests` query only shows what it last read.
Reconciliation reads the live host wallet through
`ExternalProvider.getTransactionStatus`, which validates the host's answer
(whole approval counts, an http(s) link, a non-empty broadcast hash). A
rejection, an invalid answer and `not_found` are lookup failures, never
outcomes. No lookup prompts the wallet. Steps can also wait for a request
another device handed over, in a wallet whose host tracks none: it then reads
only Yield's receipt.

## Wallet availability policy

| Wallet                                                  | Picker shows                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| Remote                                                  | Connect                                                          |
| Injected, detected                                      | Connect, in "Installed" (decided at first paint of each opening) |
| Injected with store link, desktop, not detected         | Install                                                          |
| Injected with store link, desktop, still checking       | Checking, same row and height                                    |
| Injected without store link, or on mobile, not detected | Hidden                                                           |
| Chain family with nothing visible                       | Hidden                                                           |

Rows are never added, removed or reordered while the picker is open on
desktop; a late result only changes the row's action.

## Persisted state

| Key / prefix                                     | Owner                       | Purpose                                                                                                                                                                        |
| ------------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `wc@2:*:stakekit-walletconnect`                  | WalletConnectProtocol       | Non-EVM WalletConnect sessions and pairings                                                                                                                                    |
| `wc@2:*:stakekit-appkit-presentation`            | WalletConnectPresentation   | AppKit's inert provider; never holds a session                                                                                                                                 |
| `wc@2:*:stakekit-evm-walletconnect`              | EVM WalletConnect connector | EVM WalletConnect sessions                                                                                                                                                     |
| `sk-widget@1//walletConnectSessions`             | WalletConnectProtocol       | Whether to load the SDK on the next page load                                                                                                                                  |
| `sk-widget@1//walletConnectSessionOwner/<topic>` | WalletConnectProtocol       | Namespace the topic was proposed for (one key per topic, so tabs never overwrite each other); unowned sessions are never restored. Removed on disconnect, remote end or expiry |
| `sk-widget@1//wagmi.*`                           | wagmi and family connectors | Recent connector, `loggedOut`, per-family connection and disconnect markers, and TonConnect's session (`tonconnect:*`)                                                         |

The `wc@2:*:<prefix>` entries live in WalletConnect's IndexedDB database
(`WALLET_CONNECT_V2_INDEXED_DB`), which every WalletConnect client on the
origin shares; the others are in localStorage. Where the page may not use
storage, such as in a sandboxed iframe, both stay in memory for the page.
Each key or prefix is the widget's own, so a host's wagmi, WalletConnect or
TonConnect integration keeps its state apart. WalletConnect's
providers write their records unprefixed (`wc@2:universal_provider:*`,
`wc@2:ethereum_provider:*`), and a UniversalProvider deletes every
`wc@2:universal_provider:*` record once its client holds no session; the
widget's providers get a storage that keeps theirs under the prefix
(`wc@2:universal_provider:<prefix>:*`) and hides the host's from them. Every
WalletConnect client the widget creates is given that storage, never the
SDK's default (`KeyValueStorage`), whose first load on an origin moves every
localStorage key naming WalletConnect (`walletconnect`, `wallet_connect`,
`wc@`, `wc_`) into the database and deletes it, the host's and the widget's
own `sk-widget@1//wagmi.walletConnect.*` alike; the widget's leaves
localStorage alone and writes no `wc_storage_version`, so a host's SDK still
migrates its own keys. SDKs
that take no namespace share theirs with the page and keep them: AppKit
(`@appkit/*`), TON Connect UI (`ton-connect-ui_*`) and Stellar Wallets Kit
(`@StellarWalletsKit/*`).

Logout never fails. The widget first lets go of its connection, marks the
wallet disconnected and removes `sk-widget@1//wagmi.recentConnectorId`, then
tells the wallet, for five seconds at most: a wallet or relay that cannot be
told is only logged. A non-EVM WalletConnect session that stays in the SDK
then has no owner, so it is never restored. Next logout runs
`WalletStorageCleanup`, to its end even when the disconnect unmounts the view
that asked for it. It deletes the entries of each widget WalletConnect client
that holds no session; no other database or key is touched. A wallet connected
or connecting by then keeps its storage and dialogs: the next logout clears
them.

## Tests

Every connector runs the Wallet Signer contract
(`wallet-signer-contract.isolated.test.ts`) over a fake of its wallet: a new
one adds a row, and a row skips only an event its wallet does not have.
Exercise the picker and Wallet Runtime together with fake connectors and
injected providers. For non-EVM WalletConnect, run the real protocol and
presentation over a fake `SignClient` and AppKit, sharing storage to model a
reload. For EVM, reuse a relay-free page provider across mounts to distinguish
listener cleanup from session disconnect. Browser tests cover loading each
family's SDK in the browser build.
