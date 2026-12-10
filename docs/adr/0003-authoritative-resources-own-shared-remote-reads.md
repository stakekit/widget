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
