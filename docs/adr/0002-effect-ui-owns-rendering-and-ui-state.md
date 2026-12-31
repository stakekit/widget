# Effect UI owns rendering and UI state; services own external systems

Plain TypeScript owns deterministic rules. Effect services own side effects,
external systems and the multi-step operations that combine them. Effect UI
owns rendering and the state only the tree uses: a component's Model, changed
only by its pure `update`, plus the queries it shows and the Commands and
Subscriptions it runs.

Each value has one owner. State an external system defines (Widget
Configuration, the wallet, translation, color scheme, navigation, the
transaction workflow) lives in its service; the root component subscribes once
per Widget Instance and shares it, and components declare what they read.
State that outlives a page belongs to a component placed above the pages that
use it, shared to them; it moves into a service only when non-UI code must
read it. Services never read UI state: a component passes what a service needs
as a Command argument. Pure state changes are messages; I/O is a
`Command.Service`; "while" work is a `Subscription`; one Command never calls
another, and a shared multi-step operation is a service method each Command
calls.

This gives up an ambient, read-anywhere state graph, such as an Atom registry,
for explicit owners and messages: every change is a logged message from a
known instance, components test as pure `update`/`view` with shared values
supplied, and lifetimes follow the tree. The cost is declaring and passing
what an ambient graph would let any code read.
