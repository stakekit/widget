# Lifetimes are component instances; staleness is interruption

Amends: 0011 (same principle; Atom subscriptions and family keys replaced by component instances).

A unit of relevance (a page, a modal opening, a connect attempt, a transaction
Execution, the Widget Instance) is a component instance, or a Command run
within one when the latest attempt wins (`switch`) or the user cancels.
Work that belongs to the unit is that instance's Commands, queries and
Subscriptions; unmounting the instance closes its Scope, which interrupts
in-flight work at the next asynchronous boundary. Code does not keep revision,
epoch, or generation counters and does not re-check `isCurrent` between steps
to decide whether to continue.

The owner of a lifetime is the component whose lifetime it is: a page owns its
page work, the flow-group component spanning Review, Steps and Complete owns an
Execution, and the root owns the Widget Instance's services. Long work is
issued by the instance that must outlive it, never parked in a service's
"current" slot. The Layout decides which routes share a mounted page
(ADR 0013). Back and Forward do not restore Models or query results
(`restore: false`): a remounted page starts fresh.

Interruption cannot cancel work that has already left Effect. Side effects that
must not be torn (navigation, a hand-off plus its navigation) run
uninterruptibly, so closing the Scope waits for them. Pass an `AbortSignal`
where an external API accepts one.

Checks against external mutable state remain data validation, not lifetime:
comparing a wallet's current identity before acting on it may return a typed
rejection. Value identity that distinguishes otherwise-equal instances, such as
a component key, is allowed; it never decides whether work continues.

One Transaction Flow component spans Review, Steps and Complete. Yield and
Borrow share the rules for Flow Session ownership, Handoff, Execution,
retry, Leave Confirmation and how a flow ends. Each decides what it hands
off, when its Transaction Workflow is complete and which pages it starts
from and finishes on.

Leaving Steps with nothing sent returns to Review. Once a transaction was
sent, no way out, Back included, reaches a Review that could send it again:
the flow ends on the page it started from. That holds for every Review of the
same action, also one opened beside Steps after its figures moved: what the
action does decides, not what its Review shows. A transaction counts as sent
from the moment the wallet is asked for it, as leaving can't withdraw the
request: the user, or a Safe's owners, can still approve it. It stops counting
when the wallet declines it or fails before sending it. Preparing the request
doesn't count. A Direct Transaction alone doesn't count, as its Ledger, or its
request still open in the wallet, resumes it from Review. An action continued
from Activity ends on its details, which are its Review too: continuing it
again signs the same transactions, so it joins the request still open instead
of making another. Once a flow finished, Back never returns to its Review or
Steps.

Review supplies the intake for a new Flow Session. Work that can produce a
Handoff belongs to the active Review, not to the whole Transaction Flow or
an outgoing pane. For example, switching collateral can replace Borrow
Review while the old pane is still visible. Replacing Review or losing its
Wallet Scope Owner interrupts action creation so its result cannot start
Steps for a different attempt.

Confirmation sets at most one Waiting Handoff and opens Steps. Blocked
navigation releases the Waiting Handoff. Only arrival at Steps turns it
Running and starts the Execution, a Subscription keyed by the Handoff, so
rendering or arriving again cannot start a second Transaction Workflow.
Steps and Complete share that Execution. Neither route carries the intake:
entering either without a Flow Session leaves the flow.

A leave-guarded Execution blocks navigation for Leave Confirmation.
Confirming clears the Handoff in the same update that resumes navigation
or finishes the flow, so the Execution ends before the Router moves. A
wallet request already sent runs in the Transaction Workflow service's
lifetime, which registers its late hash as a Held Hash. A Safe's proposal its
owners have not approved when the wallet stops looking is no failure: Steps
says what it waits for, and Retry, or a new Execution of the same transaction,
follows that proposal instead of making another, also after the page was loaded
again. Once the owners reject it, the Execution that made it can't propose
again; one the user confirmed after it can.
