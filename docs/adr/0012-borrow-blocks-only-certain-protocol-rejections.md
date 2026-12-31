# Borrow blocks only certain protocol rejections

The widget disables a Borrow action only when it is sure the protocol rejects
it. Every other known problem is a Borrow Constraint Warning: the user sees it
and may still submit, and the Borrow API and the chain decide.

The Risk Gate is the only widget-side block:

- **Health factor** bounds every risk-increasing change (borrow, withdraw,
  disable collateral). Withdrawing collateral behind any remaining debt,
  including interest dust the API rounds to `$0.00`, projects a health factor
  of 0 and blocks.
- **Max LTV** bounds only changes that add debt. Aave checks LTV on borrow but
  only the health factor on withdraw and collateral disable; Morpho's LLTV and
  health factor are the same limit.
- **Margins**: oracle-anchored (isolated) projections block once past the
  limit by 0.1%, absorbing a snapshot up to a minute old and a health factor
  the API rounds to four places. Without debt the anchor is headroom in USD,
  so the loan price's rounding to the cent widens that margin. Display-priced
  (pooled) projections block once past by 5%, absorbing display prices that
  differ from the protocol oracle. Overshoots inside the margin warn.

A position's current LTV and health factor are always the API's. The widget
calculates only projections, by applying the change to the API's figures. A
change to collateral it can't value exactly warns at most. When it can't
project a change that adds risk to a position already in caution or danger, it
warns and doesn't block.

A first borrow on an isolated market has no position to anchor an oracle price
on, and headroom the market's liquidity may cap is no anchor either. The
projection is then display-priced, is labelled an estimate, and warns at most,
however far past the limit. The API doesn't see Morpho or Lista collateral
supplied outside it, so a rejection is never certain.

An account whose integration couldn't be read again is projected as last read,
and warns at most: a debt repaid elsewhere since would make a block wrong for
as long as the integration doesn't answer.

A market the API reports as not lending isn't offered. One that stops lending
while it is chosen keeps its draft: the form says it can't borrow there now,
and holds only the borrow back until the market lends again.

Full repayment is not blocked when the scanned wallet balance falls short of
the debt. The scan can be stale, and the API rechecks the live balance before
it builds the action. When the API refuses an action, Review shows its
Action Rejection Reason instead of generic copy and opens no error modal. That
reason arrives in English only.

The cost of this policy is that some doomed submissions reach the API or the
chain. The alternative, blocking on every warning, rejects valid actions
whenever a snapshot, scan, or display price is stale. That fails users without
recourse, while a rejected submission at least tells them why.
