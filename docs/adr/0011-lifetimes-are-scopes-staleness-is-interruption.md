# Lifetimes are component instances; staleness is interruption

A unit of relevance (a page, a modal opening, a connect attempt, a transaction
Execution, the Widget Instance) is a component instance, or a Command run
within one when the latest attempt wins (`switch`) or the user cancels.
Work that belongs to the unit is that instance's Commands, queries and
Subscriptions; unmounting the instance closes its Scope, which interrupts
in-flight work at the next asynchronous boundary. Code does not keep revision,
epoch, or generation counters and does not re-check `isCurrent` between steps
to decide whether to continue.

The owner of a lifetime is the component whose lifetime it is: a page owns its
page work, the Transaction Flow component spanning Review, Steps and Complete
owns an Execution, and the root owns the Widget Instance's services. Long work
is issued by the instance that must outlive it, never parked in a service's
"current" slot. The Layout decides which routes share a mounted page
(ADR 0013). Back and Forward do not restore Models or query results: a
remounted page starts fresh.

Interruption cannot cancel work that has already left Effect. Side effects that
must not be torn, such as the navigation that ends a Transaction Flow, run
uninterruptibly, so closing the Scope waits for them. Pass an `AbortSignal`
where an external API accepts one.

Checks against external mutable state remain data validation, not lifetime:
comparing a wallet's current identity before acting on it may return a typed
rejection. Value identity that distinguishes otherwise-equal instances, such as
a component key, is allowed; it never decides whether work continues.

## In a Transaction Flow

Yield and Borrow share the rules below. Each decides what it hands off, when
its Transaction Workflow is complete and which pages it starts from and
finishes on.

- **Work that can produce a Handoff belongs to the active Review**, not to the
  whole Transaction Flow or an outgoing pane. Replacing Review, as switching
  collateral does, or losing its Wallet Scope Owner interrupts it, so its
  result cannot start Steps for a different attempt.
- **One Handoff starts one Execution.** Confirmation sets a waiting Handoff and
  opens Steps in the same update; only arrival at Steps starts the Execution,
  a Subscription keyed by the Handoff. Rendering or arriving again cannot
  start a second Transaction Workflow, and blocked navigation releases the
  Handoff. Steps and Complete share the Execution, and entering either without
  a Flow Session leaves the flow.
- **No way out reaches a Review that could send a transaction again**, Back
  included. Leaving Steps with nothing sent returns to Review; once a
  transaction was sent, the flow ends on the page it started from. That holds for
  every Review of the same action, also one opened beside Steps after its figures
  moved: what the action does decides, not what its Review shows. It counts as
  sent from the moment the wallet is asked for it, as leaving can't withdraw the
  request: the user, or a Safe's owners, can still approve it. It stops counting
  when the wallet declines it or fails before sending it; preparing the request
  doesn't count. An action continued from Activity ends on its details, which
  are its Review too: continuing it again signs the same transactions, so it
  joins the request still open.
- **A Direct Transaction alone doesn't count as sent**, as its Ledger, or its
  request still open in the wallet, resumes it from Review. The Ledger belongs
  to the Review's history entry and Wallet Scope Owner, above the Layout, so it
  also survives a Layout that mounts again on that Review. Submitting an intake
  opens a new entry, and with it a new Ledger.
- **A Safe's proposal still waiting for its owners is no failure.** Steps says
  what it waits for, and Retry, or a new Execution of the same transaction,
  follows that proposal instead of making another, also after the page was loaded
  again. Once the owners reject it, the Execution that made it can't propose
  again; one the user confirmed after it can. The Safe also calls a transaction it
  just executed cancelled, so only two minutes of that count as rejected. A Yield
  proposal executed after the user left needs no Execution: its hash is
  registered while the Safe is connected.
- **Leaving ends the Execution before the Router moves.** Confirming a Leave
  Confirmation clears the Handoff in the update that resumes navigation. A
  wallet request already sent outlives the Execution, in the Transaction
  Workflow service's lifetime, which registers its late hash as a Held Hash.
