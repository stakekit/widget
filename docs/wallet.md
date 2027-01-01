# Wallet handling

The Wallet Runtime owns the Widget Instance's connections, accounts, network
choices and signing. Callers use `WalletService`; they don't construct a wagmi
configuration or choose who signs. Hosts that supply their own wallet follow
[External providers](external-providers.md).

## What lives how long

**One Widget Instance.** The first accepted Host Configuration fixes the wallet
fields, Wallet Policy included; a later change is ignored with a warning.
Wallet Bootstrap captures the Wallet Topology from it once
([ADR 0004](adr/0004-widget-configuration-is-live-wallet-topology-is-fixed.md)).
A failed bootstrap captured none and can run again in a new Scope.

The wallet module registers its release **when it acquires** the wagmi
configuration, before discovery, so a start that fails later still drops its
connector listeners. Removing the element ends observations and attempts; it is
not logout.

**One browser page.** The WalletConnect SDKs cannot destroy their clients, so
successive instances share them until page unload: one `SignClient` for non-EVM
families ([ADR 0010](adr/0010-widget-owns-the-walletconnect-protocol.md)), one
`EthereumProvider` per distinct EVM configuration, and AppKit, which only shows
pairings. Each instance owns only its listeners. The next request retries a
failed client initialization.

**One dialog opening.** Closing the connect picker ends its attempt. A late
wallet answer cannot close a newer opening or report an error in it.

## Who supplies the wallets

Wallet Bootstrap picks the first Connector Mode that applies:

| Mode              | Trigger                                             | Who owns the connection                | Disconnect in the Widget |
| ----------------- | --------------------------------------------------- | -------------------------------------- | ------------------------ |
| Institutional     | `institutionalWallets`, or a variant that forces it | The Widget                             | Yes                      |
| External Provider | `externalProviders`                                 | The host; the Widget follows it        | No                       |
| Safe              | `isSafe`                                            | The Safe app                           | No                       |
| Ledger Live       | `embed=true` or `embed=1` on the page URL           | Ledger Live; the Widget picks accounts | No                       |
| Custom list       | The element's internal seam for tests               | The Widget                             | Yes                      |
| Ecosystem         | None of the above                                   | The Widget                             | Yes                      |

Configuration rejects institutional wallets with `externalProviders`.
`canDisconnect` (`runtime/capabilities.ts`) is the one rule for the last
column; the UI, logout markers and restoration all read it.

## Choosing and connecting a wallet

The picker opens on all ecosystems: Installed wallets first, then a section per
ecosystem. Chips can narrow it to one.

| Wallet                                                  | Picker shows |
| ------------------------------------------------------- | ------------ |
| Remote, or injected and detected                        | Connect      |
| Injected with store link, desktop, still checking       | Checking     |
| Injected with store link, desktop, not detected         | Install      |
| Injected without store link, or on mobile, not detected | Hidden       |

While the picker is open, a late detection changes a row's action, not its
group; the wallet moves under Installed on the next opening. A hidden wallet
that is detected, or an extension announced late (EIP-6963, Solana Wallet
Standard), gains a row, as does a Cardano wallet injected before the page has
loaded. Wallet Policy applies to those too.

A connection asks for the host's `initialChain` only if the connector supports
it. Over EVM WalletConnect a failed switch to it keeps the approved chain. A
non-EVM WalletConnect connection runs in this order:

1. The family's adapter reuses a live session that fits, without a QR.
2. Otherwise the WalletConnect Protocol Client proposes one, and WalletConnect
   Presentation shows its URI in AppKit while the picker steps aside.
3. Closing AppKit cancels the attempt, not the proposal. Retrying resumes the
   same proposal, or takes an approval that arrived meanwhile.
4. The approved session is recorded for its namespace. Its account updates
   become a wagmi `change`; its deletion or expiry, a `disconnect`.

**Another AppKit on the page.** A page has one `w3m-modal` element, which draws
only the AppKit that defined it. Where that is the host's, the picker shows the
pairing URI itself, as a link to copy (`WalletModal.pairingLink`), for EVM
WalletConnect too. Back ends the attempt and offers the wallets again. A network
switch that pairs anew, as Cosmos does, shows the link too: the network dialog
steps aside for it, and closing it ends the switch.

**SDK dialogs.** SDKs draw their dialogs in the page body, where an open Widget
dialog would cover them and take their presses. Every open one steps aside while
an SDK's shows (`WalletModal.presentationOpen`):

- AppKit and TON Connect report when their modal opens and closes. Once TON
  Connect's opened to connect a wallet, the picker stays aside until that
  attempt ends.
- The SDKs of Tron Ledger, Solana Mobile and Coinbase report nothing, so
  `connectBesideSdkDialogs` watches the page for their elements while they
  connect. For Coinbase that is only the bar that offers to open a blocked popup
  again. When such an SDK explains a failure in its own dialog, the picker
  reports it once the user closed that.

Tron Ledger's SDK loads on the first connect and takes one connect at a time: a
second one joins the first.

On a phone, the WalletConnect SDK opens the wallet app again for each request:
the one picked in AppKit, or the MetaMask or Ledger row's own. Each session
keeps its app, also when a connection reuses it without a QR. A deep link that
is a website opens in a new tab, never over the host's page. In an iframe the
SDK would open it there, so such a wallet is not opened again.

## Restoring after a page reload

The Widget holds one connection; connecting another wallet replaces it.
Restoring never shows a QR.

1. Only the wallet used last (`recentConnectorId`) is asked. A Cardano wallet
   that is not offered may be injected late, so the page's load is waited for.
   If none is known or offered then, every connector is asked at once and the
   first to connect is kept.
2. The start waits five seconds at most, reading the stored state included. A
   later answer still connects, unless the user connected or disconnected a
   wallet meanwhile. A restored Cosmos wallet without a stored public key shows
   as connecting for up to five seconds more, while the wallet is asked for it.
3. On mobile, if none connected in time, the wallet app's own injected wallet
   or the Safe is asked to connect. This prompt holds up nothing.

**Markers.** Disconnecting or replacing a wallet leaves
`<connector id>.disconnected`, which stops its restoration until the user
connects it again. The user's Disconnect also sets `loggedOut`: no wallet
connects by itself until the user connects one. Wallets that the user cannot
disconnect here are never marked and still connect.

**Authorization.** Extensions answer `isAuthorized` from the injected provider.
Cosmos, Cardano, Substrate and Stellar wallets also need the record of their
last connection, one per wallet. Restoring a Cosmos, Cardano or Substrate one
waits for the page to load before it counts as missing. A Substrate extension
and Lace cannot say whether they still allow the site, so restoring one can
prompt. Its record goes once the user declines, or the extension shares no
account.
WalletConnect families need a live session the Widget approved for that
namespace. Tron takes the first one with a mainnet account, and Substrate the
first that can sign on a configured chain, whichever account it holds.
WalletConnect's and Coinbase's SDKs load
only when a wallet needs them, so `isAuthorized` must answer from storage while
there is nothing to restore.

## Following the wallet

A connector reports another account as a wagmi `change`, and an ended session
or no shared account as a `disconnect`. A flow the account owned then ends.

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
Stellar extensions send no such event. A Cardano extension refuses to sign after
an account change; its signer then enables it again and reports the new account.
External Provider synchronization reports the host's changes.

## Choosing a network

Callers pass `WalletService.selectNetwork` a chain ID and an intent. Only
`Picker` may add a Ledger Live account; `Host` and `Recovery` only switch.
Wallet State confirms a picker's switch, not the connector's answer. A wallet
on an unsupported network stays connected so it can switch back, and
`walletNetworkRecovery` decides how from the networks a feature accepts.
A Raw External Provider may bring another account with the network, so its
switch is confirmed by the network alone.

## Reading and signing

Reads use the configured RPC transport (`getEvmClient`), never the wallet.
Every connector the Widget builds carries its Wallet Signer, or `null` when
wagmi signs for it. A method the signer lacks is one the wallet lacks.

**Owner checks.** The runtime checks the expected Wallet Scope Owner, and a
started command keeps its Wallet Command Context. A wallet can change account a
moment before Wallet State does, so a signer whose wallet reports its account
compares it again right before asking. The External Provider signer also
compares the host's current and supported chains.

**Actions a wallet can't sign.** `yieldActionSupport`
(`wallet/yield-action-support.ts`) is the one rule for which of a yield's
actions the connected wallet signs as the API built them. Earn, a position's
actions, what its row and the Manage tab's count ask for, pending-action links
and Continue read it, never the wallet's identity.
Only Ledger Live has limits, on Tron: its transactions are rebuilt from the
action's arguments, which lack the votes already cast and each unstaking step's
resource. It offers a first native stake, votes and claims. It doesn't offer
adding to a stake, which waits for a current read of the positions to rule out,
nor unstaking, unlocking, withdrawing or any other Tron yield. Continue still
signs a legacy bandwidth unfreeze that already exists: without a resource, Tron
takes bandwidth. A change to
`prepare-ledger-live-transaction.ts` that fixes one lifts its limit here.

**Cancellations.** A declined request is a Cancelled Wallet Request and leaves
the wallet connected. The shared check knows only codes 4001 and 5000; each
family's adapter turns its wallets' own wording into that rejection. Keep
wording rules per family: xBull words a missing key as a rejected request. A
host declines a signature or transaction by resolving `{ type: "cancelled" }`;
a rejected Promise is a failure, whatever its code.

**Who broadcasts.**

- Solana: a wallet that broadcasts answers with the hash. One that only signs,
  WalletConnect included, returns the transaction and the API broadcasts it.
  An Android app connected through the Mobile Wallet Adapter is asked to
  authorize the site again with each request; if it refuses, it disconnects.
  Closing the SDK's overlay, or losing the app's session, ends the request. Its
  outcome is then unknown, unless the app only signs. Closing a dialog of the
  SDK before the app was reached is a decline. Any other failure of a wallet
  that broadcasts is unknown too, unless it surely came before the send
  (`wasNotSent` in `solana/signer.ts`).
- EVM: the wallet broadcasts. The WalletConnect SDK gives a request up after
  five minutes, and loses the answer if the page was suspended for longer, so
  the outcome is then unknown. So is any other failed send, or an answer without
  a hash, unless the user refused it or the error shows it never left. A step
  with an unknown outcome is not offered again. The wallet's first refusal
  decides. After some, viem would ask again with `wallet_sendTransaction` and
  tell only that answer, so only a wallet that lacks `eth_sendTransaction` is
  asked that way. The other WalletConnect families only sign: nothing was sent,
  and Retry asks again.
- TON: the wallet broadcasts. Closing TonConnect's dialog does not end the
  request: the signer waits until the wallet answers. TonConnect receives no
  answer while the page is hidden, so the wait ends only once the request
  expired, after five minutes, and the page was then shown for 30 seconds. Its
  outcome is then unknown, as it is when no hash can be read from the answer, or
  the wallet answers with an error that doesn't surely come before the send:
  Tonkeeper sends TonConnect's `UnknownError` when a broadcast's answer was lost.
- Ledger Live: it signs and broadcasts in one request. A failure is unknown
  unless the user refused it or it is one that surely came before the broadcast
  (`wasNotSent` in `ledger/signer.ts`). Ledger Live builds a TON message body
  itself, from the fields `ton-ledger-body.ts` reads: a comment, Tonstakers'
  deposit or a jetton burn. Any other body fails before the wallet is asked, as
  the pool would receive the amount without its instruction.
- An unknown outcome (`WalletOutcomeUnknownError`) means the wallet may have
  sent the transaction and can no longer say. It offers no Retry, which could
  send a second one.
- Safe: the signer keeps each proposal in storage, so signing the same
  transaction again follows it instead of proposing twice, also after a reload.
  A Direct Transaction's proposal it keeps only for the Widget Instance's life:
  its key says what it does, so an old approval could stand in for a new one. An
  unreadable status is pending. The signer looks for about 14 minutes. A
  proposal its owners have not approved by then is no failure
  (`WalletProposalPendingError`): Steps says it waits for them, and Retry looks
  again. A failed or cancelled proposal is replaced for any Execution but the one
  that made it, whose Retry repeats the failure. The Safe calls a transaction it
  just executed cancelled until its indexer saw that, so a proposal counts as
  cancelled only once it read so for two minutes. While the Safe is connected,
  the signer also looks at stored Yield proposals, at once and every five
  minutes, and registers the hash of one executed after the user left. A step
  whose payload expired follows its stored proposal. A message the Safe would sign
  on-chain fails, and it signs no confidential-balance permit.
- Raw External Provider: the signer hands over the Unsigned Payload before any
  decoder reads it. A rejected promise or an unreadable result is an unknown
  outcome.
- External Provider: the host broadcasts. It may accept a request to broadcast
  later only when the Transaction Workflow opts in
  ([ADR 0017](adr/0017-external-transaction-requests.md)). A bare string is
  followed as the hash. Any other answer to a send that can't be read has an
  unknown outcome, except an `error` without a hash: nothing was sent.

## Persisted state

| Key / prefix                                     | Owner                       | Purpose                                                                                                                                                          |
| ------------------------------------------------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wc@2:*:stakekit-walletconnect`                  | WalletConnectProtocol       | Non-EVM sessions and pairings                                                                                                                                    |
| `wc@2:*:stakekit-appkit-presentation`            | WalletConnectPresentation   | AppKit's inert provider; never a session                                                                                                                         |
| `wc@2:*:stakekit-evm-walletconnect`              | EVM WalletConnect connector | EVM sessions                                                                                                                                                     |
| `sk-widget@1//walletConnectSessionOwner/<topic>` | WalletConnectProtocol       | The session's namespace and expiry, a key per topic so tabs don't collide; without any, no SDK is loaded                                                         |
| `sk-widget@1//walletConnectApp/<session>`        | `walletAppChoice`           | The wallet app that session's requests open; `eip155` names the EVM session                                                                                      |
| `sk-widget@1//wagmi.*`                           | wagmi and family connectors | Recent connector, `loggedOut`, connection and disconnect markers, TonConnect (`tonconnect:*`)                                                                    |
| `sk-widget@1//safeProposals/<network>:<address>` | Safe signer                 | A Safe's proposals by transaction. Dropped once failed, once cancelled for two minutes, or seven days after last seen executed; at most 100, executed ones first |

The `wc@2` entries live in the IndexedDB database that every WalletConnect
client on the origin shares, the rest in localStorage. Without usable storage,
both stay in memory. iOS can close the database while the page is in the
background; the next use opens it again. An External Provider's connection is not stored. AppKit
(`@appkit/*`), TON Connect UI (`ton-connect-ui_*`) and Stellar Wallets Kit
(`@StellarWalletsKit/*`) take no namespace. Mounting the Widget leaves their keys
alone; connecting or disconnecting a TON wallet in it changes TON Connect UI's
one record per page.
The wallet app to open again is under the SDK's own key,
`WALLETCONNECT_DEEPLINK_CHOICE`, which a host's WalletConnect shares. The Widget
replaces it with the session's own as it connects an EVM session and with each
non-EVM request, and removes it with the session.

A session one client lacks has not ended: tabs overwrite each other's stored
list. Its owner goes only when the session ends, is disconnected or expires.

**Give every WalletConnect client `walletConnectStorage(prefix)`.** The SDK's
default would damage a host's own integration: a provider without a session
deletes every unprefixed `wc@2:universal_provider:*` record, and the first load
moves every localStorage key naming WalletConnect into the database.

**Logout never fails**, and runs to its end even when it unmounts its view:

1. The Widget lets go of the connection, writes the markers and removes
   `recentConnectorId`.
2. It tells the wallet, for five seconds at most; a failure is only logged. An
   EVM WalletConnect connect meanwhile waits as long for the old session to end,
   and fails if it has not.
3. `WalletStorageCleanup` deletes the entries of each Widget WalletConnect
   client without a session, and nothing else. It is skipped if a wallet is
   connected or connecting by then.

## Tests

- A new connector adds a row to `wallet-signer-contract.isolated.test.ts`, over
  a fake of its wallet. A row skips only an event its wallet does not have.
- Test the picker with the Wallet Runtime, over fake connectors and providers.
- For non-EVM WalletConnect, run the real protocol and presentation over a fake
  `SignClient` and AppKit, sharing storage to model a reload. For EVM, reuse one
  page provider across mounts, to tell listener cleanup from a disconnect.
- Load each family's SDK in a browser test: Node misses browser build failures.
