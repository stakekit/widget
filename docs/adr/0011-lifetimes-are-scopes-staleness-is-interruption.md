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
"current" slot. Pages are keyed by their route path, so a new path is a new
instance. Back and Forward do not restore Models or query results
(`restore: false`): a revisited page starts fresh.

Interruption cannot cancel work that has already left Effect. Side effects that
must not be torn (navigation, a hand-off plus its navigation) run
uninterruptibly, so closing the Scope waits for them. Pass an `AbortSignal`
where an external API accepts one.

Checks against external mutable state remain data validation, not lifetime:
comparing a wallet's current identity before acting on it may return a typed
rejection. Value identity that distinguishes otherwise-equal instances, such as
a component key, is allowed; it never decides whether work continues.

A Transaction Flow is one flow component mounted under one key for its
Review, Steps and Complete routes, so one instance spans them and leaving them
unmounts it. Its Model is the Flow Session: the intake, read from Review's
route, the Handoff, and the Execution's latest workflow state. Confirming sets
a Waiting Handoff unless the Session holds one, and opens Steps; arriving at
Steps turns it Running, which is the only thing that starts the Execution: a
Subscription keyed by the Handoff, so a render, a remount of a page or a
repeated arrival cannot start a second workflow. Steps and Complete show the
same Execution; arriving at Review starts the Session clean. While the
workflow is leave-guarded, the flow blocks navigation and asks; confirming
clears the Handoff and retries the navigation in the same update, so the
Execution ends before the Router moves. A wallet request already sent runs in
the Transaction Workflow service's lifetime, which registers its late hash as
a Held Hash. Steps and Complete carry no route data, so entering them without
a Session, through Back, Forward or a link, finds nothing to run and leaves
the flow.
