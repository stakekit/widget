# The Widget owns the WalletConnect protocol for non-EVM families

Every non-EVM WalletConnect wallet (Solana, Stellar, Tron, Cosmos, and
Substrate) uses one Widget-owned WalletConnect Protocol Client: a single
`@walletconnect/sign-client` instance, created lazily on first use and shared
by every Wallet Runtime in the document for the page's lifetime. A SignClient
holds its relayer subscription until the page unloads, and its metadata is
constant for the page, so runtimes do not initialize their own. Each Wallet
Runtime still scopes its own session listeners and connect attempts and
releases them when it closes.

Family libraries, where a family uses one, own only its extension and injected
wallets. A family's WalletConnect wallet is a small owned adapter that maps the
family's account and signing interface to that namespace's JSON-RPC methods,
restores unexpired sessions on reload, and disconnects only its own session
topic.

Library-provided WalletConnect clients each create their own client with
different SDK versions and storage prefixes, and each carries its own defects:
storage shared with unrelated clients, sessions that cannot be restored,
blanket pairing deletion, URI polling, and remote session ends that never reach
wagmi. Owning the protocol costs a few hundred lines of adapter code per
family. It makes session isolation, restoration, and cancellation one
implementation instead of one per library.

## EVM stays on wagmi's connector logic

wagmi's `walletConnect` connector already handles chain switching and EIP-1193
events. The Widget keeps a copy of it that takes its `EthereumProvider` rather
than initializing one, so mounts with the same options share one provider. The
copy also connects whatever comes of the switch to the asked chain, and lets go
of a session before the relay confirms its end. Move EVM onto the owned client
only if that connector becomes a source of defects.

## Each client has its own storage

The non-EVM client (`stakekit-walletconnect`), the EVM provider
(`stakekit-evm-walletconnect`) and AppKit's provider
(`stakekit-appkit-presentation`) each keep their sessions and records under
their own prefix. With an SDK or wagmi default, the Widget and a host's own
WalletConnect integration would read and delete each other's sessions. The
accepted cost is that a session stored under another prefix, wagmi's default
`clientTwo` included, is not restored: its user connects once more. Changing a
prefix has that same cost.

## AppKit only presents

Reown AppKit is only the WalletConnect Presentation: it shows the pairing URI
and wallet explorer through manual WalletConnect control. It receives its own
inert `UniversalProvider`, because AppKit otherwise creates a default-prefix
provider, observes and patches the provider it is given, and refuses to open
while it believes it is connected. No protocol session ever passes through
AppKit.

A page has one AppKit modal element, which draws only the AppKit that defined
it. Where that is the host's, the wallet picker presents the pairing URI itself,
as a link to copy.
