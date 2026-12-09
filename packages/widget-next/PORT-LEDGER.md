# Port ledger

Every `main` commit touching `packages/widget` since `feat/yield-widget` was cut from `main` at `a574a69e7f` (spec §1, §9). Whoever merges `main` in appends each new such commit as `pending`; its port is its own issue. A module copied into `widget-next` takes later `main` fixes only through this ledger, since `#legacy/*` imports see them through the merge. Cutover needs no `pending` row.

Status is one of:

- `pending`
- `ported in <sha>`: the `feat/yield-widget` commit that ported it
- `n/a: <reason>`: nothing in `widget-next` needs it, and why

| Commit       | Subject                                              | Date       | Status                                                                     |
| ------------ | ---------------------------------------------------- | ---------- | -------------------------------------------------------------------------- |
| `ed5dbbebc5` | ci(release): release @stakekit/widget 0.0.302 (#648) | 2026-12-09 | n/a: release bump of the old package (version, changelog); nothing to port |
