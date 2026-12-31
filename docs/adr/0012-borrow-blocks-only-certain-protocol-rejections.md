# Borrow blocks on risk only for certain protocol rejections

The widget blocks a Borrow action for its risk only when it is sure the
protocol rejects it. Every other known problem is a Borrow Constraint Warning:
the user sees it and may still submit, and the Borrow API and the chain decide.

## The Risk Gate

The Risk Gate is the only block based on risk:

- **Health factor** bounds every risk-increasing change (borrow, withdraw,
  disable collateral). Withdrawing collateral behind any remaining debt,
  including interest dust the API rounds to `$0.00`, projects a health factor
  of 0 and blocks.
- **Max LTV** blocks only changes that add debt to a pooled account. Aave
  checks LTV on borrow but only the health factor on withdraw and collateral
  disable. An isolated market enforces only its liquidation threshold: for
  Morpho the two are the same limit, and Lista advertises a max LTV 2% lower
  that neither its API nor the chain enforces, so passing it warns.
- **Margins** keep an imprecise projection from blocking. Oracle-anchored
  (isolated) projections block once past the limit by 0.1%, absorbing a
  snapshot up to a minute old and a health factor the API rounds to four
  places. Display-priced (pooled) projections block once past by 5%, absorbing
  display prices that differ from the protocol oracle. Overshoots inside the
  margin warn.
- **Debt at or above collateral** is the exception to the pooled margin: added
  debt that leaves the debt worth at least all the collateral blocks even
  within the 5%.

A position's current LTV and health factor are always the API's. The widget
calculates only projections, by applying the change to the API's figures.
Where a projection isn't sure, it warns at most:

- **Collateral it can't value exactly.** When it can't project a change that
  adds risk at all, it warns only on a position already in caution or danger.
- **Collateral that newly backs a pooled account.** It is valued at its base
  limits, with or without debt. The account can be in e-mode, which lends more,
  and nothing shows it: the API sends no limits for an account without
  collateral, and collateral outside the category keeps its base limits. No
  category lends more than collateral is worth, so a borrow still blocks when
  it fails with the new collateral counted in full. A borrow against collateral
  the account's own limits already describe, or more of it, blocks at those
  limits.
- **A withdrawal from mixed collateral in e-mode.** The API sends the account's
  limits, not which collateral e-mode raises. What leaves is taken to be that
  collateral, so what stays isn't overstated while the API describes every holding.
- **A first borrow on an isolated market.** With no debt yet, there is no
  health factor to project from. An existing position's USD headroom anchors
  the projection when it is demonstrably below the market liquidity cap. That
  headroom was priced and capped at another moment than the market's own
  figures. Headroom more than 5% below what the collateral backs at display
  prices may have been capped, so it is no anchor.
  Without such an anchor the projection uses display prices and is
  labelled an estimate: the API may miss Morpho or Lista collateral supplied
  outside it.
- **Fees the API only estimates.** An allocator's fee for one market can be
  lower than the default the API publishes, and a project can charge its supply
  fee on the first deposit only. The projection includes both fees, but the
  gate blocks only what fails without them. BlueBundle's fee is charged as
  published, so it counts.
- **An account last read before its integration failed.** A debt repaid
  elsewhere since would make a block wrong for as long as the integration
  doesn't answer.

## Availability is not risk

An action can also be unavailable because there is nothing valid to submit,
which says nothing about risk. A borrow waits until its position can be read. A
market the API reports as not lending isn't offered; one that stops lending
while it is chosen keeps its draft and holds only the borrow back until the
market lends again.

Full repayment is not blocked when the scanned wallet balance falls short of
the debt. The scan can be stale, and the API rechecks the live balance before
it builds the action. When the API refuses an action, Review shows its Action
Rejection Reason, which arrives in English only, instead of generic copy.

A closed market has no limits to check an amount against, so its balances leave
whole or not at all. All of a debt can be repaid, even as last read, since the
request names no amount. All of a supply can be withdrawn once it was read again
and backs no debt. In a pool, other collateral might cover that debt, but the
widget can't tell, and repaying it stays possible.

## Consequences

Some doomed submissions reach the API or the chain. The alternative, blocking
on every warning, rejects valid actions whenever a snapshot, scan, or display
price is stale. That fails users without recourse, while a rejected submission
at least tells them why.
