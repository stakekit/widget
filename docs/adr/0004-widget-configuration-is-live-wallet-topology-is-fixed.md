# Widget Configuration remains live while Wallet Topology is fixed at bootstrap

Amends: 0004 (same decision; React composition and Atom runtimes replaced by the element and per-instance Layers).

Normalized Widget Configuration remains live for a Widget Instance, while
Wallet Bootstrap captures connector mode, provider presence, and
connector-construction policy as fixed Wallet Topology. This supports normal
host updates without rebuilding wallet infrastructure from mixed-era inputs.
A Wallet Bootstrap that failed established no topology, so it may run again
with a new snapshot. Once one succeeds, its topology is fixed.

The Application API Identity (API key, base, Yields and Borrow API URLs) and
Borrow enablement are also fixed, at mount: API transports, Borrow sources and
operations, and the initial route read them once per Widget Instance. When a
Host Configuration update changes any of them, or the Wallet Topology, the
Widget Configuration service keeps the mount values, applies the rest of the
update, and reports the ignored keys as a `yield-config-warning`; adding or
removing `externalProviders` is a `yield-config-error`. Applying such a change
means replacing the `<yield-widget>` element.

The Layout is live but never changes under a running Execution, whose
Transaction Flow is mounted in it: replacing the Layout would end the
Execution. From the moment the Transaction Workflow starts until the user
leaves Steps or Complete, the Widget Configuration service keeps the Layout
shown, together with everything derived from it: yield grouping, the condensed
Earn presentation, the mount animation and the Presentation Settings. The rest
of an update still applies at once. When the Execution ends, the latest
accepted `layout` applies; earlier held values are never shown. A held change
is not reported to the host, since it is delayed, not ignored.

The element batches property and attribute writes within a task and passes
them to the Widget Configuration service as one Host Configuration. The root
component provides every service Layer once per Widget Instance; Layers are
built at mount, never rebuilt from props, and finalized when the element is
removed. A new element is a new Widget Instance with fresh services.
