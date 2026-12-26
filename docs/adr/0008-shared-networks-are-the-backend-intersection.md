# Shared Networks are the backend intersection

A Network used in shared Widget domain data must be declared by both the Legacy
and Yield backends. The domain Network module composes their generated schemas
as an intersection rather than trusting either backend alone or admitting their
union, so a one-sided rollout cannot enter shared domain state before both
required product-data sources support it.

Wallet Bootstrap obtains the current project's enabled network IDs from the
Yield API and narrows them to Wallet Networks. It does not consult or fall back
to the Legacy enabled-networks endpoint.

## Wallet Networks

One wallet-domain catalogue declares Wallet Network support. Its keys define
Wallet Network, and its values provide each one's protocol family, Wallet
Routing ID and Protocol Chain Identity. Every Wallet Network has a routing ID;
its Protocol Chain Identity is explicitly unmodelled when the Widget has no
genuine protocol-native identity for it. A synthetic routing ID is never
treated as a native identity.

Protocol family is intrinsic to a Network; which adapter connects it and which
Wallet Signer signs for it are not. Connector Modes such as Ledger Live and
External Provider route across families. Adapters therefore take chain
identities from the catalogue, but own their RPC endpoints, currency metadata,
icons, connector construction and supported-network coverage. A Network that is
not a Wallet Network gets no family or category.

## Host-facing chain IDs

The public chain-ID names and values are compatibility interfaces: `as const`
objects with same-name value-union types, exported through the Domain contract.
`MiscChainIds` is one such name, not a protocol family. `initialChain` is
numeric; accepting non-numeric Wallet Routing IDs would be a separate
product-interface change.

The chain IDs a host wallet reports are any integers: one that is no Wallet
Routing ID is an unsupported network, never a Wallet Network.
`SupportedSKChainIds` is the public type of the IDs the Widget itself uses.

Built-in support for a Wallet Network does not imply support in host-supplied
External Providers. A host wallet is offered only a `HostWalletNetwork`, one
whose transactions `SKTx` can carry; Host Configuration, the External
Provider's chains and its decoder share that definition. Stellar is outside it:
its numeric routing ID is private to the Widget and stays out of the public
chain-ID contracts.
