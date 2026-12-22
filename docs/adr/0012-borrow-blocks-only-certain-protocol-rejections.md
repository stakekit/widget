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
- **Max LTV** bounds only changes that add debt. Aave checks LTV on borrow but
  only the health factor on withdraw and collateral disable; Morpho's LLTV and
  health factor are the same limit.
- **Margins** keep an imprecise projection from blocking. Oracle-anchored
  (isolated) projections block once past the limit by 0.1%, absorbing a
  snapshot up to a minute old and a health factor the API rounds to four
  places. An existing debt-free position can anchor even its first borrow
  when positive USD headroom is demonstrably below the market liquidity cap.
  The margin widens to account for rounding of headroom and the loan price.
  Display-priced (pooled) projections
  block once past by 5%, absorbing display prices that differ from the protocol
  oracle. Overshoots inside the margin warn.
- **Debt at or above collateral** is the exception to the pooled margin: added
  debt that leaves the debt worth at least all the collateral blocks even
  within the 5%.

A position's current LTV and health factor are always the API's. The widget
calculates only projections, by applying the change to the API's figures.
Where a projection isn't sure, it warns at most:

- **Collateral it can't value exactly.** When it can't project a change that
  adds risk at all, it warns only on a position already in caution or danger.
- **An isolated borrow without an oracle anchor.** With no existing position
  or with headroom that market liquidity may cap, a debt-free projection uses
  display prices and is labelled an estimate. It cannot block: the API may
  miss Morpho or Lista collateral supplied outside it.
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

## Consequences

Some doomed submissions reach the API or the chain. The alternative, blocking
on every warning, rejects valid actions whenever a snapshot, scan, or display
price is stale. That fails users without recourse, while a rejected submission
at least tells them why.
