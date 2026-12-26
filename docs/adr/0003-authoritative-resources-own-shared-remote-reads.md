# Authoritative Resources own shared remote reads

Each canonical cacheable remote fact has one named Resource, a
`Query.Service`, that owns request identity, caching, freshness, idle
retention, polling, pagination (`InfiniteService`), invalidation and
stale-result suppression. Components declare the Resources they show and
render their results; they never copy fetched data into a Model or build a
parallel cache. The API transport retries every read's transient failures
with backoff, so a Resource adds no retries of its own.

Invalidation is by typed Reactivity keys on one Reactivity service per Widget
Instance, so every writer reaches the entries components watch. The
Transaction Workflow doesn't invalidate: it publishes Widget Domain Events,
and one projection in application composition turns them into invalidations
for the Wallet Scope Owner they name. The workflow so stays unaware of which
Resources show what it changed. A service whose own write changes a Resource,
such as revealing confidential balances, invalidates its keys directly.

A read fails silently while a previous value is shown. Whether a failure with
nothing to show opens the rich-error modal or an inline retry is the reading
component's choice, made through one shared helper; the Resource stays the
same either way.

When several Resources answer one question, the Module combining them owns
the subscriptions and what Retry refreshes, not each screen. Borrow Positions
combines a Wallet Scope Owner's Borrow Account Snapshots with **all** markets
on that Network: a holding outside the catalog for Borrow Entry must remain
manageable. Retry includes both reads and the integrations the snapshots
depend on, since a failure in any one can prevent the first result.

Each integration's Borrow Account Snapshot is read apart, so one that fails
takes no other with it. A failed read keeps the snapshot last read this
session, marked as such, or leaves the account unknown; it never reads as an
empty account. A Borrow Entry needs only its own market's integration.

The same owner's last usable Borrow Positions can still be shown after a
failed refresh. Complete cannot use them to decide whether a Market Position
is still open: it requires a post-action account refresh of the action's
integration and successful, settled results from both reads. A market the API
lists but the widget can't read leaves its position unknown, not closed, and
Complete doesn't settle on it.
