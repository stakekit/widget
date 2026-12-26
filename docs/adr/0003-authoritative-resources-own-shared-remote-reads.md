# Authoritative Resources own shared remote reads

Amends: 0003 (same decision; the mechanism changes from Atom to `Query.Service`).

Each canonical cacheable remote fact has one named Resource, a
`Query.Service`, that owns request identity, caching, freshness, idle
retention, polling, retry (inside its fetcher), pagination (`InfiniteService`),
invalidation and stale-result suppression. Components declare the Resources
they show and render their results; they never copy fetched data into a Model
or build a parallel cache.

Invalidation is by typed Reactivity keys on one Reactivity service per Widget
Instance, so service writers, such as the transaction workflow, invalidate the
same entries components watch. Each Widget Instance has its own query cache.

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
integration and successful, settled results from both reads. Once it had them, everything both Resources
show is from after the action, so it follows them through later refetches.
