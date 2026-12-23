# Yield Widget

An embeddable widget, the `<yield-widget>` custom element, that lets a wallet
owner discover yields, enter and manage yield positions, and borrow against
collateral. Use these names in code, tests, issues, and discussions; this file
defines vocabulary, not implementation.

## Language

### Embedding

**Widget Instance**: The Widget running in one connected `<yield-widget>`
element, from the element's connection through its removal. A browser document
runs at most one at a time.
_Avoid_: Application Runtime Generation

**Host Configuration**: The typed values the embedding host sets on the
element, as properties or attributes.

**Host Event**: A `yield-*` DOM event the element dispatches to tell the host
something.
_Avoid_: callback, tracking callback

**Host Slot**: A named slot of the element where the host places its own
content: `footer` below the frame, `chain-picker` in place of the network
picker.

**Widget Configuration**: The normalized, authoritative current configuration
derived from Host Configuration. Parts of it, such as the **Application API
Identity**, are fixed for the **Widget Instance**.

**Application API Identity**: The normalized API key and endpoint set of a
**Widget Instance**.

**Host Profile**: The named capabilities a host variant enables, plus the
**Appearance Preset** and **Presentation Setting** overrides that give the host
its look. Features read capabilities, never variant names.

**Layout**: The page arrangement a Widget Instance presents: the **Compact
Layout** or the **Dashboard Layout**. It is independent of the host variant.
_Avoid_: variant, flavour, classic

**Compact Layout**: The single-column Layout that shows one page at a time
under the widget header, with Earn, positions, and activity as tabs.
_Avoid_: classic, widget variant

**Dashboard Layout**: The wide Layout with Yield Category, Borrow, Manage, and
Activity tabs, showing details beside the page.
_Avoid_: dashboard variant

**Manage tab**: The Dashboard Layout's section for held yield and Borrow
positions. Not a **Manage flow**.

**Widget Domain Event**: An immutable fact that a meaningful occurrence
completed. It carries identity for observers but does not prescribe a mutation.

**Widget Maintenance**: The application-wide state in which new user journeys
are unavailable.

### Design System

**Design System**: The Owned Module that holds every visual decision of the
Widget. Features and application composition build UI only by composing it.
_Avoid_: shared UI, component library

**Appearance**: The host's semantic description of the Widget's look: a color
scheme, **Color Roles** for each scheme, and radius, control-height, font, and
weight settings.
_Avoid_: theme, theme tokens

**Color Role**: A named semantic color every Design System part reads, such as
`surface`, `textMuted`, or `accent`, with a value per color scheme.
_Avoid_: color token, palette color

**Appearance Preset**: A Design System-owned set of Appearance values that a
Host Profile names to give a partner host its look.
_Avoid_: skin, host theme

**Presentation Setting**: A named visual choice, such as call-to-action size,
gutter, tabs indicator, or surface style, resolved from the Layout and the Host
Profile. It is named after the difference, never after a Layout or host.
_Avoid_: Layout style, variant style

### Wallet

**Network**: A canonical blockchain or protocol network identity supported
across the Widget's shared product data.

**Wallet Network**: A Network on which the Widget can construct and operate a
wallet connection.

**Enabled Wallet Networks**: The project's active Networks, as the Yield API
reports them, narrowed to Wallet Networks.

**Protocol Chain Identity**: A Network's native identity within its protocol,
such as an EVM numeric chain ID, Cosmos string chain ID, or Substrate genesis
hash.

**Wallet Routing ID**: The identifier wallet integrations use to select a
Wallet Network. It may be protocol-native or assigned by the Widget.

**External Provider**: A wallet the host connects and supplies to the Widget
through Host Configuration, in place of the Widget's own wallet connections.

**External Provider Chain ID**: A numeric chain ID an **External Provider**
reports or accepts. The host's wallet can report one that is no **Wallet Routing
ID**, and so an unsupported network.

**Raw External Provider**: An **External Provider** that receives each
transaction as its **Unsigned Payload** and names its networks by **Network**,
not by **External Provider Chain ID**.
_Avoid_: native provider

**Unsigned Payload**: A transaction exactly as its API returned it for signing,
before any conversion for a wallet.
_Avoid_: native payload, raw transaction

**External Provider Snapshot**: The latest host-supplied wallet identity,
supported networks, and operations of an **External Provider**.

**Wallet Runtime**: Wallet capabilities and state belonging to one Widget
Instance.

**Wallet Bootstrap**: The establishment of Wallet Topology and initial Wallet
State, before which the Wallet Runtime is unavailable. Only one that failed can
run again.

**Wallet Bootstrap Snapshot**: The immutable inputs captured together when
Wallet Bootstrap begins.

**Wallet Topology**: The network set, Connector Mode, and connector-construction
policy a successful Wallet Bootstrap fixes for the Widget Instance.

**Wallet Policy**: Host Configuration that filters, orders, and groups the
wallets the Widget offers. It is part of what fixes the **Wallet Topology**, so
it does not change after mount.

**Connector Mode**: The mutually exclusive source of connectors selected at
Wallet Bootstrap.

**Wallet State**: The authoritative current connection, account, network, and
connector details owned by the wallet service.

**Wallet Scope**: An immutable execution snapshot of a Wallet Scope Owner and
relevant additional addresses. It can remain available while Wallet State is
connecting.

**Wallet Scope Owner**: A Wallet Scope's network and primary address. EVM
addresses compare case-insensitively; additional addresses are not owner
identity.

**Wallet Command Context**: The wallet-routing snapshot captured when a command
begins. A started command retains it even if current Wallet State changes.

**WalletConnect Protocol Client**: The single Widget-owned WalletConnect client
for non-EVM sessions. Each session belongs to one namespace and one topic.

**WalletConnect Presentation**: The display of a pending pairing URI as a QR
code, wallet explorer, wallet deep link, or link to copy. It never owns protocol
sessions.

**Wallet Signer**: How a connected wallet signs for the Widget, including
recognizing its own **Cancelled Wallet Request**. A signing method it lacks is a
capability the wallet lacks.
_Avoid_: driver, adapter (for the signer; a family's adapter builds connectors)

**Cancelled Wallet Request**: A connection, signature, or transaction request
the user declined in their wallet before acceptance. It is not a failure, and
not the cancellation of an accepted **External Transaction Request**.
_Avoid_: rejection, rejected request

### Tokens and amounts

**Token Identity**: Canonical network, exact symbol, and contract address when
present. EVM addresses compare case-insensitively; non-EVM addresses compare
exactly.

**Base Unit Amount**: An integer count of a token's smallest indivisible unit.

**Value Token**: The token a position balance's amount is quoted and priced in:
the yield's underlying asset.
_Avoid_: base token, underlying token (for a balance's pricing)

**Shares**: A position balance's amount in its share token, such as vault
shares or a wrapped token, when that token differs from its Value Token.
_Avoid_: holding, receipt balance

**Exit Unit**: The token an exit amount is entered in: the **Exit Source** when
the exit takes one, the share token when it accepts only **Shares**, otherwise
the **Value Token**.

**Exit Source**: The staked token an exit takes, for a yield whose position can
hold several, such as Lido's stETH and wstETH. An exit takes one at a time.
_Avoid_: input token (outside the action command)

**Exit Receive Token**: The token an exit pays out, chosen from the exit's
advertised options.
_Avoid_: output token (in copy)

### Earn

**Earn Catalog**: The authoritative project-enabled, enterable categories,
tokens, yields, and validators under the current filters, plus any
**Display-only Yields** the project offers.

**Display-only Yields**: A fixed set of yields closed to deposits that the
Earn Catalog still lists.

**Earn Selection**: The category, token, yield, validators, and entry values
currently resolved for an Earn journey.

**Earn Selection Reconciliation**: The deterministic resolution of the current
Earn Selection from prior selection, Entry Intent, initialization, preferences,
Wallet Scope Owner, and Earn Catalog.

**Earn Initialization**: The one-time capture of host or deep-link parameters
for the first Earn Selection.

**Earn Readiness**: The condition in which every authoritative fact required by
the resolved Earn path has a usable value.

**Yield Entry**: A user's pre-execution attempt to add tokens to an Earn
Selection.

**Yield Entry Readiness**: The closed availability state Loading, Empty,
Ineligible, Refreshing, or Ready supplied by an entry surface.

**Unknown Earn Balance**: Absence of usable balance data for an Earn token. It
is distinct from a known zero balance.

**Validator Policy**: Host Configuration that constrains eligible or preferred
validators for a network.

**Yield Category**: A kind of yield (staking, DeFi, or real-world assets) by
which yields are grouped, ordered, and filtered.
_Avoid_: dashboard category

**Yield Provider Order**: Host Configuration that ranks yield providers within
each Yield Category. It ranks yields, never validators.

**Risk Rating**: A Rater's own grade for a yield, such as Credora `A-` or
Staking Rewards `BB`.
_Avoid_: risk level

**Risk Score**: Yield.xyz's 1 to 5 normalisation of a Risk Rating, 1 the least
risky, so Risk Ratings from different Raters compare. A Risk Rating can have
none.
_Avoid_: safety score

**Rater**: The source of a Risk Rating.

**Eligible Validator**: A validator satisfying the selected yield's
requirements and current Validator Policy.

**Preferred Validator**: An Eligible Validator that the Validator Policy names
preferred, or that the API marks preferred unless the Validator Policy excludes
the API's choices.

**Initial Validator**: The validator selected before the user picks one.
A link requesting a validator selects it if eligible, or none if unmatched.
Without a request, the first validator choice is selected.

**Yield Reward Rate**: The current rate advertised for a yield, independent of
validator choice.

**Validator Reward Rate**: The current rate belonging to one Eligible Validator.

**Non-earning Validator**: A validator a position is staked with that is jailed
or inactive, so it pays no rewards whatever its Validator Reward Rate.

**Effective Reward Rate**: The rate for the current Earn Selection: the
unweighted mean of selected validators with rates, otherwise the Yield Reward
Rate.

**Rate Composition**: A reward rate split into the yield's own rate, protocol
incentives and the Campaign Incentive Rate, each in its own rate type; nothing
is converted between APR and APY.

**Position Reward Rate**: The one rate a held position shows everywhere, for
what this wallet earns on it. It can differ from the **Yield Reward Rate**
through its validators or the wallet's own share of a **Campaign**.

**Reward Rate History**: A yield-scoped time series of Yield Reward Rate
snapshots, not validator or Effective Reward Rates.

**Campaign**: A project-scoped, sponsor-funded incentive on one yield, with a
budget, schedule, Campaign Minimum, per-wallet cap, and payout cadence.
_Avoid_: boost, promotion

**Campaign Incentive Rate**: The part of a Yield Reward Rate its Campaign adds,
an APR shown as the API gives it.

**Campaign Lifecycle**: Where a Campaign stands: upcoming, active, ending soon,
paused, or ended.

**Campaign Minimum**: The least Qualifying Balance a wallet needs before it
earns the Campaign Incentive Rate. Not the yield's entry minimum, which limits a
single deposit.
_Avoid_: threshold, minimum (alone)

**Campaign Offer**: The banner at the top of Earn offering a yield with an
earning Campaign while the selected yield has none.

**Qualifying Balance**: A wallet's balance in a Campaign's yield as the backend
counts it against the Campaign Minimum, as of its last accrual; it can trail
the live position balance.
_Avoid_: counted balance, position balance (for this)

### Confidential vaults

**Confidential Vault**: A yield whose position balances are encrypted on-chain,
so only the Wallet Scope Owner can read their amounts.

**Confidential Token**: The encrypted counterpart of an underlying token, held
and transferred without revealing amounts.

**Confidential Handle**: The on-chain reference to one encrypted amount. A
changed amount has a new handle.
_Avoid_: ciphertext, encrypted value

**Revealed Balance**: An encrypted amount the Wallet Scope Owner decrypted for
display.
_Avoid_: cleartext, decrypted value, confidential value

**Hidden Token Balance**: A wallet's Confidential Token balance, which the API
cannot read. It is an Unknown Earn Balance until revealed.

**Confidential Conversion**: The Direct Transactions that turn an underlying
token into its Confidential Token before a deposit.

**Allowance Reset**: An approval to zero sent before a new approval, because
some tokens refuse to change one non-zero allowance to another.

**Confidential Action Preparation**: The creation of a Confidential Vault's
Yield Action after confirmation, from an **Action Command** whose hidden amount
is first encrypted or decrypted. It takes the place of an **Action Preview**;
confidential-vault code shortens it to Action Preparation. Not Borrow's action
preparation, which builds an Action Command before **Review**.

**Instant Exit**: A Confidential Vault exit paid out in the underlying token
right away, its amount public.

**Private Exit**: A Confidential Vault exit that joins the next redemption batch
and pays out the Confidential Token, its amount hidden.

**Unwrap Finalize**: The second **Confidential Action Preparation** of an
**Instant Exit**, which decrypts the unwrapped amount and prepares the withdrawal
that completes it.
_Avoid_: follow-up

**Planned Step**: A step Steps lists before the API returns it. It never signs.

**In-flight Cancel**: The cancellation of a pending balance, broadcast but not
yet confirmed.

### Borrow

**Borrow Network**: A Wallet Network on which the Widget offers Borrow markets
and can prepare Borrow actions.

**Borrow Entry**: The journey for selecting a market, entering borrow and
collateral amounts, and preparing a new or expanded Market Position.

**Borrow Account Snapshot**: The decoded provider snapshot of one wallet
owner's balances and risk facts for an integration and network.

**Market Position**: An existing Borrow position in one market, including its
balances, Pending Actions, local metrics, and governing Risk Position.

**Borrow Positions**: The Wallet Scope aggregate of Market Positions and
Unmanaged Balances, and the resolver for the Risk Position governing a catalog
market.

**Unmanaged Balance**: A debt or supply in a market the Widget doesn't have, as
the API closed it or the Widget can't read it, so it belongs to no Market
Position.

**Risk Position**: The solvency view for either a pooled account or isolated
market, including semantic projections for proposed changes.

**Account Risk Position**: A Risk Position shared by pooled Market Positions for
one integration and network.

**Market Risk Position**: A Risk Position owned by one isolated market.

**Risk Unavailable**: A typed absence of consistent inputs for a risk
projection. It never describes a position's current figures, and it is neither
a blocker nor a substitute metric.

**Borrow Constraint Warning**: A known problem with a proposed Borrow change,
such as insufficient liquidity or balance, attached to its Action Command for
review. It never blocks.

**Risk Gate**: The single allow, warn, or block decision on the risk of a
proposed Borrow change, made from its Risk Position projection. It blocks only
what the protocol surely rejects; a projection that rests on an estimate warns
at most.

**Risk Band**: How close a position with debt sits to liquidation: safe,
caution, or danger. It informs; the **Risk Gate** decides.

**Action Rejection Reason**: The API's own message when it refuses to create an
action.

### Errors

**API Request Failure**: A failure of one API request, normalized once at the
API boundary into a typed outcome: unreachable, invalid request, error status
with its presentable body, or unreadable response.

**Rich Error**: A schema-validated, presentable failure detail, from the API's
error body or the Widget itself.

**Rich Error Identity**: A stable error name used to find Error Copy; it is not
user-facing text.

**Error Copy**: The user-facing title, details, and solution for one Rich Error
Identity.

**Remote Error Catalog**: The hosted collection of Error Copy keyed by Rich
Error Identity.

**Local Error Fallback**: Widget-owned Error Copy used when the Remote Error
Catalog lacks an identity.

### Portfolio

**Portfolio Completeness**: Whether every position source active for the current
Wallet Scope, and every yield and Borrow integration those sources cover, has
usable data. An incomplete portfolio may retain positions but is neither empty
nor fully known.

**Unchecked Yield**: A yield whose balance the API could not read, so whether
the Wallet Scope Owner holds it now is unknown. It leaves **Portfolio
Completeness** unmet; it is never a zero balance.
_Avoid_: failed position, missing position

**Unchecked Integration**: A Borrow integration whose account could not be read
again, so what the Wallet Scope Owner holds and owes there now is unknown. It
leaves **Portfolio Completeness** unmet; it is never an account without debt.
_Avoid_: empty account, failed integration

**Pending Action**: An action a position balance currently offers, such as
claiming rewards, withdrawing, or cancelling a pending deposit.

**Required Pending Action**: A Pending Action the position needs taken, such
as a payout to collect, an unlock, or a Redelegation away from a Non-earning
Validator. Claiming rewards is not one.
_Avoid_: urgent action

**Redelegation**: Moving a staked balance from one validator to another
without unstaking it.
_Avoid_: Restake, Move stake

### Transactions

**Entry Intent**: User-authored pre-execution values retained for an active entry
surface and Wallet Scope Owner. Values entered with no wallet connected pass to
the first Wallet Scope Owner that connects.

**Transaction Flow**: A Wallet Scope-bound journey through Review, Steps, and
Complete.

**Yield Transaction Flow**: A Transaction Flow that enters, exits, or manages a
yield position through a Yield Action.
_Avoid_: classic flow

**Manage flow**: A Yield Transaction Flow that runs one Pending Action on a
position balance. Not the **Manage tab**.

**Borrow Transaction Flow**: A Transaction Flow that applies a Borrow action to
a new or existing Market Position.

**Review**: The Transaction Flow stage where the user inspects what will happen
and confirms it.

**Steps**: The Transaction Flow stage that shows each transaction's progress
while a Transaction Workflow runs.

**Complete**: The Transaction Flow stage shown once its Transaction Workflow
completes.

**Flow Session**: One user attempt to complete a Transaction Flow, with immutable
intake and Wallet Scope from Review through Complete.
_Avoid_: session

**Action Command**: A prepared instruction describing the protocol action the
user intends before the action is created.

**Action Preview**: A freshly prepared action candidate inspected during Review.

**Yield Action**: The created yield action and transactions required to carry
out an Action Command.

**External Transaction Request**: A host wallet's request to execute one
transaction of a **Yield Action**. It remains pending, even after approval,
until broadcast or an unsuccessful **External Request Outcome**.
_Avoid_: pending approval, pending action

**External Request ID**: The host's permanent identifier for an **External
Transaction Request**, unique within the Yield project. It is distinct from the
on-chain transaction hash.

**External Request Outcome**: The host's report of broadcast, rejection,
cancellation, expiry, or failure of an **External Transaction Request**.
Broadcast alone does not establish confirmation.

**Handoff**: What Review gives Steps on confirmation: a previewed Yield Action,
a **Confidential Action Preparation**, or a created Borrow action. A Flow Session
holds at most one.
_Avoid_: confirmation, source

**Execution**: The Steps-and-Complete portion of a Flow Session for one
Handoff.
_Avoid_: Execution Attempt

**Leave Confirmation**: The question asked before a user action in the Widget
ends an Execution whose Transaction Workflow has work under way. Leaving
abandons its remaining transactions.

**Transaction Workflow**: One execution of a transaction plan, from any
**Confidential Action Preparation** through signing, broadcast, and confirmation
to completion.
_Avoid_: engine, executor

**Direct Transaction**: A transaction the Widget builds and broadcasts itself,
which no Yield Action records.
_Avoid_: conversion step, widget transaction

**Direct Transaction Ledger**: The record of the Direct Transactions sent and
confirmed for one Review of one Wallet Scope Owner. It lasts as long as the
user can return to that Review, so a later Execution resumes them instead of
sending them again.

**Held Hash**: A broadcast hash the API had not yet acknowledged when its
Transaction Workflow ended, including one a wallet returns only after the
workflow ended, or one a Safe's proposal came to since. The Widget still registers it.

**Post-Transaction Reconciliation**: A Wallet Scope Owner-bound refresh of
authoritative balances and positions after a Transaction Workflow ends.

**Activity**: The Wallet Scope Owner's feed of recent Yield Actions and Borrow
actions, and their details.

**Continuable Yield Action**: A **Yield Action** in **Activity** waiting for a
valid next step, whose proceeds go to its **Wallet Scope Owner**.

**Yield Action Continuation**: A Yield Transaction Flow confirmed from an
Activity details Review for a Continuable Yield Action. It executes the existing
Yield Action without creating an Action Preview or another Yield Action.
