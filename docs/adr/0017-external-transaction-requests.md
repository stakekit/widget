# Resume External Transaction Requests by the host's ID

A host wallet can accept a transaction long before it broadcasts it. A Held
Hash (ADR 0011) cannot recover a hash the Widget Instance never received.
For API-backed Yield transactions, Yield records the host's External Request
ID against the original transaction so any authorized user can resume the
same Yield Action without keeping the initiating tab open.

## Ownership

- The host owns authorization, approvals, signing and broadcast. Implementing
  `getTransactionStatus(externalId)` lets `sendTransaction` return
  `{ type: "pending", externalId }` instead of an immediate hash. The host
  deduplicates concurrent calls and retries for the same `txMeta.txId`.
  Different Yield Actions remain independent.
- Yield owns the permanent mapping from a project-unique, non-secret External
  Request ID to one transaction. It tracks the External Request Outcome
  separately from chain status. Approval is not broadcast, and broadcast is
  not confirmation. A verified broadcast takes precedence over a conflicting
  host report. Approval counts, progress and links stay with the host.
- The Widget registers the ID as soon as the host accepts the request. The
  External Requests service reconciles requests for the current Wallet Scope
  Owner with the host and Yield, whether or not Steps is open. A lookup
  failure or loss of access is not permission to sign again.
- Reconciliation belongs to a service (ADR 0002), not to a Resource, because
  it writes: it registers hashes, reports outcomes and publishes Widget
  Domain Events. It must also run while no component watches it, and the
  Transaction Workflow, a service, waits on it. The Resource components
  declare (ADR 0003) only reads the service's latest snapshot and leaves
  polling and freshness to it.

## Consequences

We use the host's existing transaction history rather than require a second
lookup by Yield ID or reserve the step in Yield before calling the wallet.
If the Widget Instance disappears between host acceptance and registration,
Yield may never learn which request to track. Keep Leave Confirmation until
Yield acknowledges the ID. Retry a failed registration with the same ID,
never by sending the transaction again.
If Yield still refuses it after the user left, tell the host, which holds a
request Yield won't track.

After registration, leaving ends the Execution, not the request. The host
can report the outcome directly to Yield by External Request ID. Without
that optional report, tracking may wait until an authorized user reopens
the widget. Neither elapsed time nor a temporary outage ends a request.

Only an active Execution automatically advances after confirmation.
Background reconciliation never prompts the wallet. Activity offers Continue
for a valid next step even after seven days. An expired payload requires a
fresh Review, not a silent replacement. On Review itself, Confirm prepares an
expired preview again, and asks for a new confirmation when anything Review
shows has changed.

This decision does not change immediate wallet results, message signing,
Borrow or Direct Transactions. Direct Transactions in particular have no
Yield transaction against which to register the request.
