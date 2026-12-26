# One Widget Instance per browser document

Amends: 0001 (multiple instances are now refused rather than left to the host).

The Widget supports one connected `<yield-widget>` per browser document.
Document-global wallet discovery, the shared WalletConnect Protocol Client,
translation and host integrations assume a single Widget Instance. A second
connected element renders an "only one widget per page" notice instead of the
Widget and dispatches `yield-error`; the first keeps working. Disconnecting the
first lets the next element connected afterwards mount.

The element is defined once per document: defining it again, as when both the
npm build and the CDN module load, is skipped with a console warning naming
both versions when they differ.

## Considered options

- **Leaving concurrent instances to the host's discretion** (the previous
  decision). Rejected: per-instance Layers make a second instance render, but
  wallet discovery and the WalletConnect client are document-wide, so two
  instances fail in ways a host cannot diagnose.
