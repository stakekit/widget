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

When an update changes a fixed value, the Widget Configuration keeps the
original, applies the rest and reports the ignored fields as
`yield-config-warning`; adding or removing `externalProviders` is a
`yield-config-error`. Applying such a change means replacing the
`<yield-widget>` element.

**The Layout** is live but never changes under a running Execution, whose
Transaction Flow is mounted in it: replacing the Layout would end the
Execution. From the moment the Transaction Workflow starts until the user
leaves Steps or Complete, the Widget Configuration keeps the Layout shown,
together with everything derived from it. The rest of an update still applies
at once, and the latest accepted `layout` applies when the Execution ends. A
held change is not reported to the host, since it is delayed, not ignored.

The element batches property and attribute writes within a task into one Host
Configuration, so cross-field rules never judge half an update. Instance
services are built once, at mount; the wallet and Transaction Workflow
services are built once per wallet start. Neither is rebuilt from a
configuration change, and all are finalized when the element is removed.
