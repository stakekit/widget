# Widget Configuration remains live while Wallet Topology is fixed

Normalized Widget Configuration remains live for a Widget Instance, except for
what its transports and wallets are built from. This supports normal host
updates without rebuilding wallet infrastructure from mixed-era inputs.

**Fixed at mount.** The Application API Identity (API key, base, Yields and
Borrow API URLs), Borrow enablement and the host's Wallet Topology fields,
Wallet Policy included, keep their mount values. So does whether the host
supplies `externalProviders`; the supplied wallet's own details stay live.

**Fixed at Wallet Bootstrap.** Wallet Bootstrap captures Connector Mode,
Enabled Wallet Networks and connector-construction policy as Wallet Topology.
One that failed established no topology, so it may run again: the retry builds
the wallet services anew and reads the enabled networks again, but the
host's fixed fields still have their mount values. Once one succeeds, its
topology is fixed.

For property writes and `config` replacements, a changed fixed field keeps
its original value and triggers `yield-config-warning`. Adding or removing
`externalProviders` instead triggers `yield-config-error` and preserves the
previous provider. Other valid settings can still apply. By contrast,
`update()` accepts only live fields: a patch containing a fixed field, like any
patch invalid by itself, is reported and discarded in full, and the rest of its
batch is checked without it. Replace the element to change a fixed setting.

**The host wallet never waits for a valid request.** The element checks a
request whole: one invalid field keeps the last accepted configuration, and the
request waits for a later write to complete it. The host's wallet is the
exception, in a rejected request and in a discarded patch. A valid one applies
at once. An invalid one disconnects the last, unless it stays on its account and
chain. Keeping the last one would show, and ask to sign with, an account the
host may have left.

**The Layout** is live but never changes under a running Execution, whose
Transaction Flow is mounted in it: replacing the Layout would end the
Execution. From the moment the Transaction Workflow starts until the user
leaves Steps or Complete, the Widget Configuration keeps the Layout shown,
together with everything derived from it. The rest of an update still applies
at once, and the latest accepted `layout` applies when the Execution ends. A
held change is not reported to the host, since it is delayed, not ignored.

The element checks synchronous writes together in a microtask. A later
Promise callback can run after that check, even within the same task.
Write interdependent fields together.

Instance services are built once, at mount; the wallet and Transaction Workflow
services are built once per wallet start. Neither is rebuilt from a
configuration change, and all are finalized when the element is removed. An
element inserted again starts a new Widget Instance from its request or, when
that is invalid, from the last accepted configuration.
