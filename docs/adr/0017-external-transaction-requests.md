# Resume External Transaction Requests by the host's ID

A host wallet can accept a transaction long before it broadcasts it. A Held
Hash (ADR 0011) cannot recover a hash the Widget Instance never received.
For the transactions of a Yield Action, the Yield API records the host's
External Request ID against the original transaction so any authorized user can
resume the same Yield Action without keeping the initiating tab open.

## Ownership

- The host owns authorization, approvals, signing and broadcast. Implementing
  `getTransactionStatus(externalId)` lets `sendTransaction` return
  `{ type: "pending", externalId }` instead of an immediate hash. The host
  deduplicates concurrent calls and retries for the same `txMeta.txId`.
  Different Yield Actions remain independent.
- The Yield API owns the permanent mapping from a project-unique, non-secret External
  Request ID to one transaction. It tracks the External Request Outcome
  separately from chain status. Approval is not broadcast, and broadcast is
  not confirmation. A verified broadcast takes precedence over a conflicting
  host report. Approval counts, progress and links stay with the host.
- The Widget registers the ID as soon as the host accepts the request. The
  External Requests service reconciles requests for the current Wallet Scope
  Owner with the host and the Yield API, whether or not Steps is open, and
  follows each broadcast one until the chain confirms or fails it. A lookup
  failure or loss of access is not permission to sign again. A rejected lookup
  may be a denial, so it hides the host's approvals and link.
- Only another Wallet Scope Owner starts reconciliation over. A host that
  renders again passes a new provider object each time, which the Widget can't
  tell from another wallet with the same address. Either way each lookup uses
  the provider configured then, and an answer a previous one still gives
  counts, because the ID names one request of that owner. An answer for an
  owner no longer connected is dropped.
- Reconciliation belongs to a service (ADR 0002), not to a Resource, because
  it writes: it registers hashes, reports outcomes and publishes Widget
  Domain Events. It must also run while no component watches it, and the
  Transaction Workflow, a service, waits on it. The Resource Activity uses
  (ADR 0003) only reads the service's latest snapshot and leaves
  polling and freshness to it.

## Consequences

The host's existing transaction history is enough: it needs no second lookup by
Yield transaction ID, and no step is reserved in the Yield API before calling
the wallet. The cost is a gap: if the Widget Instance disappears between host
acceptance and registration, the Yield API may never learn which request to
track. Leave Confirmation therefore stays until the API acknowledges the ID,
and a failed registration retries with the same ID, never by sending the
transaction again. After the user left, a failure that may pass is retried for
as long as the Widget Instance lives. The Widget keeps an accepted ID in memory
until the API acknowledges it, so reopening the transaction registers it instead
of asking the wallet. If the API refuses the ID (409 or 412), that is final: the
wallet that accepted it is told once, at the first refusal, as it holds a
request the API won't track.

After registration, leaving ends the Execution, not the request. The host
can report the outcome directly to the Yield API by External Request ID. Without
that optional report, tracking may wait until an authorized user reopens
the widget. Neither elapsed time nor a temporary outage ends a request.

Only an active Execution automatically advances after confirmation.
Background reconciliation never prompts the wallet. Activity offers Continue
for an externally executed action's valid next step whatever its age, and for
other actions only within seven days. An expired payload requires a fresh
Review, not a silent replacement, so the user always confirms what the wallet
will sign.

This decision does not change immediate wallet results, message signing,
Borrow or Direct Transactions. Direct Transactions in particular have no Yield
API transaction against which to register the request.
