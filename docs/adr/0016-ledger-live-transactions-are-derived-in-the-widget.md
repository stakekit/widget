# Ledger Live Transactions are derived in the widget

The Yield API stays wallet-agnostic: it returns each chain's native unsigned
payload and never a Ledger Live format or hardware app id.
The widget derives every Ledger Live Transaction from that one transaction's
own payload, never from action arguments, and refuses a payload it cannot
convert instead of guessing a mode. Where Ledger Live's typed fields can carry
everything the Yield API built, the widget decodes the payload into them, so
Ledger Live shows its own confirmation and opens the right device app. Where
they cannot (Solana, whose typed form holds one operation per transaction),
the widget has Ledger Live sign the payload's exact bytes. The widget requires
Ledger Live 4.24.0 or later, the first release that signs raw Solana bytes on
desktop and mobile: a Ledger Live that reports an older or unreadable version
gets an update notice instead of the widget. When Ledger Live does not report
its version at all, the widget still opens, so being admitted does not prove
the minimum. It owns the Ledger-only
knowledge this needs: hardware app ids per yield and which networks it can
convert. A yield is enterable in Ledger Live when its network is one of those
and the yield carries the Yield API's existing `supportsLedgerWalletApi`
mechanic; exits and pending actions are never gated.

The legacy API's server-built Ledger payloads (`ledgerWalletAPICompatible`)
are the behaviour this replaces. Rebuilding transactions from action arguments
(widget 0.0.271 to 0.0.301) lost per-step data: claims without a validator,
Tron votes that replace earlier votes, every step carrying the whole amount.

## Consequences

- A Yield API change to a native payload format can break Ledger Live signing
  without any Ledger-specific API change; the widget's conversion fixtures
  catch it.
- Signer-managed steps (a Tezos reveal Ledger Live adds itself) and arguments
  only Ledger Live can supply (Cosmos and Tezos public keys) are solved in the
  widget, or by API changes any client benefits from, never by a Ledger flag.
  Ledger Live public keys reach the Yield API as the connector's Additional
  Addresses, the same route every connector uses.
