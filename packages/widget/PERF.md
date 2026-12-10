# Performance

`mise run perf:compare -- --label "<run>"` writes this file (spec §8,
`scripts/perf/compare.ts`); edit only the sign-offs. It builds the package,
serves the widget with the journeys' MSW fixtures and a 500-token wallet
(`scripts/perf/scenario.ts`), and drives Chromium with 4× CPU
throttling over the DevTools Protocol.

- **Earn ready:** the compact playground without a wallet, from navigation
  start until Earn's call-to-action ("Connect wallet") is enabled with a token
  preselected.
- **Amount typing:** the compact playground with its scripted wallet; for each
  of the keystrokes `1234567890` in the amount field, keydown until the
  field shows the amount and its USD value; the worst keystroke counts.
- **500-token picker:** the same page; the click on the token until the
  picker's first row is visible, and the filter's last keystroke until the
  list shows only the matching tokens.
- **Mount/remove:** a bare host page loading the `/define` entry: 20 cycles
  of mount until the mount animation completes, then remove; heap after the
  last mount over heap after the first, and widget roots
  (`[data-sk-root]`) left in the heap after the last remove.
- **Stake flows:** the scripted-wallet page; heap growth over 5 stakes of
  1 ETH, Earn ready to Earn ready.
- **Recorded only:** Earn → Review (the call-to-action's click until Review's
  Confirm is enabled, first stake) and the frame's mount (its first size until
  its height last changed, Earn ready page).

Times are DOM conditions on the journeys' test ids, observed by an injected
`MutationObserver` with `performance.now()` (`scripts/perf/page-probe.ts`);
heap is used JS and DOM heap after forced garbage collection. Each measure has
a warm-up run, then rounds that run each pass once, so both passes share the
machine's load as it changes; the two passes show how steady each median is
(under 5% is steady).

Each gate holds its measures to absolute budgets in every pass (`budgets`
in `scripts/perf/report.ts`), set from this machine's latest figures with
the margin each states. They assume an Apple M1 Max (10 cores, 32 GB) on
macOS, headless Chromium, 4× CPU throttling and no other heavy
load; on other hardware, or under load, read the figures against a fresh run
here rather than the budgets. Earn → Review and the frame's mount are
recorded only.

- Earn ready: ≤ 1300 ms (1262 ms in run "after the removal leak fix"; 3% margin).
- Amount typing, worst of 10 keystrokes: ≤ 20 ms (the old widget's 18–19 ms × 1.10, the gate before budgets; 18 ms in run "after the typing fix (amount typing only)"; well under spec §8's 100 ms).
- 500-token picker: open: ≤ 80 ms (78 ms on 2026-12-10 at commit `124ceee423`, under a load average of 12 (the picker was last recorded at 227 ms, before its fixes); 3% margin).
- 500-token picker: filter: ≤ 30 ms (24 ms in the same measurement as the picker's open; 25% margin, as a 30 ms figure moves by a few ms run to run).
- 20 mount/remove cycles: heap after the last mount ÷ after the first: ≤ × 1.300 (the developer accepted × 1.25 (see Sign-offs); × 1.250 in run "page WalletConnect client", 0.05 noise margin).
- 20 mount/remove cycles: detached widget roots (worst run): ≤ 0 (a removed widget leaves nothing reachable).
- 5 stake flows: heap growth: ≤ 8.00 MB (6.92 MB in run "stake flows measurable"; 16% margin).

Runs up to "page WalletConnect client" compared with the old widget
(`0.0.x`), measured on the same fixtures and settings while both packages
lived side by side; their tables are kept as history. The old widget's
figures the gates read then (the slower pass of the last run that measured
each): Earn ready 1199 ms, amount typing 18 ms, picker open 81 ms, picker
filter 35 ms, 5 stake flows' heap growth 7.89 MB, each ≤ old × 1.10; and
mount/remove heap ≤ first mount × 1.10.

## Run: after the Design System

2026-12-09, commit `de9fea3a9d` on `yw/11-perf`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 4.7 → 3.0.

### Gates

| Gate                             | Measure                                                             | Old widget (pass 1) | New widget (pass 1) | ratio (pass 1) | Old widget (pass 2) | New widget (pass 2) | ratio (pass 2) | Limit                                        | Status             |
| -------------------------------- | ------------------------------------------------------------------- | ------------------- | ------------------- | -------------- | ------------------- | ------------------- | -------------- | -------------------------------------------- | ------------------ |
| Earn ready                       | Earn ready                                                          | 1459 ms             | not yet measurable  | —              | 1473 ms             | not yet measurable  | —              | ≤ old × 1.10                                 | not yet measurable |
| Amount typing                    | Amount typing, worst of 10 keystrokes                               | 17 ms               | not yet measurable  | —              | 17 ms               | not yet measurable  | —              | ≤ old × 1.10 and < 100 ms                    | not yet measurable |
| 500-token picker open and filter | 500-token picker: open                                              | 82 ms               | not yet measurable  | —              | 92 ms               | not yet measurable  | —              | each ≤ old × 1.10                            | not yet measurable |
|                                  | 500-token picker: filter                                            | 36 ms               | not yet measurable  | —              | 35 ms               | not yet measurable  | —              |                                              |                    |
| 20 mount/remove cycles           | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.791             | × 2.307             | 1.29           | × 1.798             | × 2.307             | 1.28           | heap ≤ first mount × 1.10, no detached roots | fail               |
|                                  | 20 mount/remove cycles: detached widget roots (worst run)           | 1                   | 20                  | 20.00          | 0                   | 20                  | —              |                                              |                    |
| 5 stake flows' heap growth       | 5 stake flows: heap growth                                          | 7.19 MB             | not yet measurable  | —              | 7.77 MB             | not yet measurable  | —              | ≤ old × 1.10                                 | not yet measurable |

Not yet measurable, with what the warm-up run hit:

- New widget: EarnReady never held within 30 s (Earn ready; Frame height: mount until settled).
- New widget: EarnReadyWithWallet never held within 30 s (Amount typing, worst of 10 keystrokes; 500-token picker: open; 500-token picker: filter; 5 stake flows: heap growth; Page transition: Earn → Review).

### Recorded only

| Measure                           | Old widget (pass 1) | New widget (pass 1) | Old widget (pass 2) | New widget (pass 2) |
| --------------------------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| Page transition: Earn → Review    | 350 ms              | not yet measurable  | 351 ms              | not yet measurable  |
| Frame height: mount until settled | 2051 ms             | not yet measurable  | 2046 ms             | not yet measurable  |

### Pass to pass

Moved by 5% or more: Old widget 500-token picker: open; Old widget 20 mount/remove cycles: detached widget roots (worst run); Old widget 5 stake flows: heap growth.

| Widget     | Measure                                                             | Pass 1  | Pass 2  | Difference |
| ---------- | ------------------------------------------------------------------- | ------- | ------- | ---------- |
| Old widget | Earn ready                                                          | 1459 ms | 1473 ms | 1.0%       |
| Old widget | Amount typing, worst of 10 keystrokes                               | 17 ms   | 17 ms   | 0.6%       |
| Old widget | 500-token picker: open                                              | 82 ms   | 92 ms   | 11.9%      |
| Old widget | 500-token picker: filter                                            | 36 ms   | 35 ms   | 5.0%       |
| Old widget | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.791 | × 1.798 | 0.4%       |
| Old widget | 20 mount/remove cycles: detached widget roots (worst run)           | 1       | 0       | 100.0%     |
| Old widget | 5 stake flows: heap growth                                          | 7.19 MB | 7.77 MB | 8.0%       |
| Old widget | Page transition: Earn → Review                                      | 350 ms  | 351 ms  | 0.2%       |
| Old widget | Frame height: mount until settled                                   | 2051 ms | 2046 ms | 0.2%       |
| New widget | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 2.307 | × 2.307 | 0.0%       |
| New widget | 20 mount/remove cycles: detached widget roots (worst run)           | 20      | 20      | 0.0%       |

## Run: after Earn

2026-12-09, commit `e3195e91c6` on `yw/17b-earn`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 6.3 → 3.6.

### Gates

| Gate                             | Measure                                                             | Old widget (pass 1) | New widget (pass 1) | ratio (pass 1) | Old widget (pass 2) | New widget (pass 2) | ratio (pass 2) | Limit                                        | Status             |
| -------------------------------- | ------------------------------------------------------------------- | ------------------- | ------------------- | -------------- | ------------------- | ------------------- | -------------- | -------------------------------------------- | ------------------ |
| Earn ready                       | Earn ready                                                          | 1207 ms             | 1182 ms             | 0.98           | 1160 ms             | 1188 ms             | 1.02           | ≤ old × 1.10                                 | pass               |
| Amount typing                    | Amount typing, worst of 10 keystrokes                               | 20 ms               | 107 ms              | 5.51           | 19 ms               | 112 ms              | 5.85           | ≤ old × 1.10 and < 100 ms                    | fail               |
| 500-token picker open and filter | 500-token picker: open                                              | 73 ms               | 146 ms              | 2.00           | 74 ms               | 149 ms              | 2.01           | each ≤ old × 1.10                            | fail               |
|                                  | 500-token picker: filter                                            | 32 ms               | 89 ms               | 2.79           | 32 ms               | 93 ms               | 2.91           |                                              |                    |
| 20 mount/remove cycles           | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.794             | × 2.695             | 1.50           | × 1.794             | × 2.686             | 1.50           | heap ≤ first mount × 1.10, no detached roots | fail               |
|                                  | 20 mount/remove cycles: detached widget roots (worst run)           | 0                   | 20                  | —              | 0                   | 20                  | —              |                                              |                    |
| 5 stake flows' heap growth       | 5 stake flows: heap growth                                          | 7.74 MB             | not yet measurable  | —              | 7.70 MB             | not yet measurable  | —              | ≤ old × 1.10                                 | not yet measurable |

Not yet measurable, with what the warm-up run hit:

- New widget: Button never held within 30 s (5 stake flows: heap growth; Page transition: Earn → Review).

### Recorded only

| Measure                           | Old widget (pass 1) | New widget (pass 1) | Old widget (pass 2) | New widget (pass 2) |
| --------------------------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| Page transition: Earn → Review    | 359 ms              | not yet measurable  | 360 ms              | not yet measurable  |
| Frame height: mount until settled | 2066 ms             | 2152 ms             | 2069 ms             | 2147 ms             |

### Pass to pass

Every median measured in both passes moved by under 5%.

| Widget     | Measure                                                             | Pass 1  | Pass 2  | Difference |
| ---------- | ------------------------------------------------------------------- | ------- | ------- | ---------- |
| Old widget | Earn ready                                                          | 1207 ms | 1160 ms | 3.9%       |
| Old widget | Amount typing, worst of 10 keystrokes                               | 20 ms   | 19 ms   | 1.5%       |
| Old widget | 500-token picker: open                                              | 73 ms   | 74 ms   | 1.0%       |
| Old widget | 500-token picker: filter                                            | 32 ms   | 32 ms   | 0.3%       |
| Old widget | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.794 | × 1.794 | 0.0%       |
| Old widget | 20 mount/remove cycles: detached widget roots (worst run)           | 0       | 0       | 0.0%       |
| Old widget | 5 stake flows: heap growth                                          | 7.74 MB | 7.70 MB | 0.6%       |
| Old widget | Page transition: Earn → Review                                      | 359 ms  | 360 ms  | 0.3%       |
| Old widget | Frame height: mount until settled                                   | 2066 ms | 2069 ms | 0.2%       |
| New widget | Earn ready                                                          | 1182 ms | 1188 ms | 0.5%       |
| New widget | Amount typing, worst of 10 keystrokes                               | 107 ms  | 112 ms  | 4.6%       |
| New widget | 500-token picker: open                                              | 146 ms  | 149 ms  | 1.5%       |
| New widget | 500-token picker: filter                                            | 89 ms   | 93 ms   | 4.6%       |
| New widget | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 2.695 | × 2.686 | 0.3%       |
| New widget | 20 mount/remove cycles: detached widget roots (worst run)           | 20      | 20      | 0.0%       |
| New widget | Frame height: mount until settled                                   | 2152 ms | 2147 ms | 0.2%       |

## Run: after the removal leak fix

2026-12-09, commit `7e38bf9d88` on `yw/34-removal-leak`; Chromium 159.0.8154.6, 4× CPU throttling; median of 5 runs per pass, 2 passes on the same builds; load average 9.6 → 4.0.

### Gates

| Gate                             | Measure                                                             | Old widget (pass 1) | New widget (pass 1) | ratio (pass 1) | Old widget (pass 2) | New widget (pass 2) | ratio (pass 2) | Limit                                        | Status             |
| -------------------------------- | ------------------------------------------------------------------- | ------------------- | ------------------- | -------------- | ------------------- | ------------------- | -------------- | -------------------------------------------- | ------------------ |
| Earn ready                       | Earn ready                                                          | 1187 ms             | 1262 ms             | 1.06           | 1199 ms             | 1251 ms             | 1.04           | ≤ old × 1.10                                 | pass               |
| Amount typing                    | Amount typing, worst of 10 keystrokes                               | 19 ms               | 177 ms              | 9.43           | 18 ms               | 179 ms              | 9.99           | ≤ old × 1.10 and < 100 ms                    | fail               |
| 500-token picker open and filter | 500-token picker: open                                              | 79 ms               | 226 ms              | 2.87           | 81 ms               | 227 ms              | 2.82           | each ≤ old × 1.10                            | fail               |
|                                  | 500-token picker: filter                                            | 35 ms               | 170 ms              | 4.83           | 34 ms               | 170 ms              | 4.97           |                                              |                    |
| 20 mount/remove cycles           | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.794             | × 1.281             | 0.71           | × 1.794             | × 1.281             | 0.71           | heap ≤ first mount × 1.10, no detached roots | fail               |
|                                  | 20 mount/remove cycles: detached widget roots (worst run)           | 0                   | 0                   | —              | 0                   | 0                   | —              |                                              |                    |
| 5 stake flows' heap growth       | 5 stake flows: heap growth                                          | 7.86 MB             | not yet measurable  | —              | 7.96 MB             | not yet measurable  | —              | ≤ old × 1.10                                 | not yet measurable |

Not yet measurable, with what the warm-up run hit:

- New widget: Button never held within 30 s (5 stake flows: heap growth; Page transition: Earn → Review).

### Recorded only

| Measure                           | Old widget (pass 1) | New widget (pass 1) | Old widget (pass 2) | New widget (pass 2) |
| --------------------------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| Page transition: Earn → Review    | 353 ms              | not yet measurable  | 355 ms              | not yet measurable  |
| Frame height: mount until settled | 2075 ms             | 2150 ms             | 2076 ms             | 2145 ms             |

### Pass to pass

Every median measured in both passes moved by under 5%.

| Widget     | Measure                                                             | Pass 1  | Pass 2  | Difference |
| ---------- | ------------------------------------------------------------------- | ------- | ------- | ---------- |
| Old widget | Earn ready                                                          | 1187 ms | 1199 ms | 1.0%       |
| Old widget | Amount typing, worst of 10 keystrokes                               | 19 ms   | 18 ms   | 4.8%       |
| Old widget | 500-token picker: open                                              | 79 ms   | 81 ms   | 1.9%       |
| Old widget | 500-token picker: filter                                            | 35 ms   | 34 ms   | 2.8%       |
| Old widget | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.794 | × 1.794 | 0.0%       |
| Old widget | 20 mount/remove cycles: detached widget roots (worst run)           | 0       | 0       | 0.0%       |
| Old widget | 5 stake flows: heap growth                                          | 7.86 MB | 7.96 MB | 1.3%       |
| Old widget | Page transition: Earn → Review                                      | 353 ms  | 355 ms  | 0.5%       |
| Old widget | Frame height: mount until settled                                   | 2075 ms | 2076 ms | 0.1%       |
| New widget | Earn ready                                                          | 1262 ms | 1251 ms | 0.8%       |
| New widget | Amount typing, worst of 10 keystrokes                               | 177 ms  | 179 ms  | 0.8%       |
| New widget | 500-token picker: open                                              | 226 ms  | 227 ms  | 0.2%       |
| New widget | 500-token picker: filter                                            | 170 ms  | 170 ms  | 0.0%       |
| New widget | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.281 | × 1.281 | 0.0%       |
| New widget | 20 mount/remove cycles: detached widget roots (worst run)           | 0       | 0       | 0.0%       |
| New widget | Frame height: mount until settled                                   | 2150 ms | 2145 ms | 0.2%       |

### Mount/remove: what the remaining growth is (issue 34)

Written by hand for the developer's gate decision; a rerun with this label
replaces it. Evidence from heap snapshots of the same bare host page
(unthrottled, an unminified build of the fix, `453354c4f9`) after each remove and two
forced collections, with retainer paths followed from the GC roots:

- Nothing of a removed widget stays reachable: no element, shadow root,
  widget root or Effect UI root (0 detached roots above;
  `tests/app/widget-removal.browser.test.ts`). Before the fix every removed
  instance was kept through its wallet connectors: WalletConnect's page-wide
  core (`window._walletConnectCore_clientTwo`) kept each instance's EVM
  provider, whose listeners were wagmi's, bound to the connector, whose
  `connect` held the instance's runtime (Effect UI's root, then the shadow
  root's container); wagmi's `getConnectors` kept the last instance's
  connectors in module state. `src/app/wallet-sdk-release.ts` releases both
  when the wallet scope closes.
- The heap after a remove grows fast for the first cycles, then slowly:
  17.96 MB after cycle 1, 21.39 MB after 10, 22.01 MB after 20, 22.53 MB
  after 30 (about 0.05 MB per cycle from cycle 10 on).
- Of the 4.1 MB allocated between cycles 1 and 10 and still alive, 3.2 MB
  is V8 compiled code and feedback (`InstructionStream` 2.1 MB,
  `TrustedByteArray` 0.5 MB, `FeedbackVector` 0.2 MB, `Code` 0.16 MB), held by
  the widget's module functions: the JIT optimizing code as repeated mounts
  make it hot. Shared one-time page state; it levels off.
- About 0.3 MB is the last instance's translation (i18next's resource store),
  held through an Effect UI `WeakMap` entry keyed by an object of
  `CompactEarnPage`'s query definition, whose value is the component's last
  `reads`. Bounded: the next mount replaces it.
- The steady 0.05 MB per cycle is WalletConnect's own objects: each instance's
  EVM connector (`createEvmWallets` in the old package's wallet services)
  starts its own EthereumProvider, UniversalProvider and SignClient on the
  page-wide core, whose relayer and expirer keep the SignClient's engine
  listeners for the page's life. Since the fix they no longer reach the
  instance. Ending it needs the wallet services to share one EVM WalletConnect
  provider per page, as `wallet-connect-protocol.ts` shares its SignClient
  (`sharedSignClients`): a change to `packages/widget`'s wallet services,
  outside issue 34. The old widget builds its wallets with the same code
  (its own × 1.79 is not broken down here).

So at 20 cycles about 3 MB of the growth is JIT warm-up and about 1 MB is
WalletConnect's per-mount objects, over a first mount of about 20 MB: the
× 1.28 above fails the × 1.10 limit on page state the widget does not own.

## Run: stake flows measurable

2026-12-10, commit `3bf7ec0818` on `yw/perf-stake-flows`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 5.5 → 3.7.

### Gates

| Gate                       | Measure                    | Old widget (pass 1) | New widget (pass 1) | ratio (pass 1) | Old widget (pass 2) | New widget (pass 2) | ratio (pass 2) | Limit        | Status |
| -------------------------- | -------------------------- | ------------------- | ------------------- | -------------- | ------------------- | ------------------- | -------------- | ------------ | ------ |
| 5 stake flows' heap growth | 5 stake flows: heap growth | 7.68 MB             | 6.92 MB             | 0.90           | 7.89 MB             | 6.41 MB             | 0.81           | ≤ old × 1.10 | pass   |

### Recorded only

| Measure                        | Old widget (pass 1) | New widget (pass 1) | Old widget (pass 2) | New widget (pass 2) |
| ------------------------------ | ------------------- | ------------------- | ------------------- | ------------------- |
| Page transition: Earn → Review | 340 ms              | 325 ms              | 348 ms              | 326 ms              |

### Pass to pass

Moved by 5% or more: New widget 5 stake flows: heap growth.

| Widget     | Measure                        | Pass 1  | Pass 2  | Difference |
| ---------- | ------------------------------ | ------- | ------- | ---------- |
| Old widget | 5 stake flows: heap growth     | 7.68 MB | 7.89 MB | 2.8%       |
| Old widget | Page transition: Earn → Review | 340 ms  | 348 ms  | 2.3%       |
| New widget | 5 stake flows: heap growth     | 6.92 MB | 6.41 MB | 7.4%       |
| New widget | Page transition: Earn → Review | 325 ms  | 326 ms  | 0.4%       |

### Stake flows: where the growth is

Written by hand; a rerun with this label replaces it. Evidence from the same
scripted-wallet page, unthrottled, heap after two forced collections after each
of 12 flows, and heap snapshots after flows 2 and 12 (new widget):

- Most of the growth is the first flow: Review, Steps and Complete load and
  build once (new widget 24.3 → 30.9 MB, old 19.1 → 23.6 MB). From flow 1 to
  flow 12 both grow about 0.2 MB per flow, with collections moving single
  readings by ±1 MB.
- No flow outlives the next: after flow 12 only flow 12's transaction hash is
  in the heap, the query cache holds the same entries as after flow 2, and
  Effect UI the same 66 component instances.
- Of what grows between flows 2 and 12, about 1.8 MB is V8 compiled code (the
  JIT warming up); the rest is the new widget's playground's event log (about six
  `yield-*` entries per flow, at most 200 kept), the DevTools network buffer
  the harness's request routing fills, and layout of the log's rows. The perf
  probe's 30 s condition timers also kept closures alive until the probe
  cleared them on success (fixed in the harness before this run).

## Run: after the typing fix (amount typing only)

2026-12-10, commit `907d0916d8` on `yw/perf-typing`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 2.6 → 4.5.

### Gates

| Gate                             | Measure                                                             | Old widget (pass 1) | New widget (pass 1) | ratio (pass 1) | Old widget (pass 2) | New widget (pass 2) | ratio (pass 2) | Limit                                        | Status             |
| -------------------------------- | ------------------------------------------------------------------- | ------------------- | ------------------- | -------------- | ------------------- | ------------------- | -------------- | -------------------------------------------- | ------------------ |
| Earn ready                       | Earn ready                                                          | not yet measurable  | not yet measurable  | —              | not yet measurable  | not yet measurable  | —              | ≤ old × 1.10                                 | not yet measurable |
| Amount typing                    | Amount typing, worst of 10 keystrokes                               | 17 ms               | 17 ms               | 0.99           | 18 ms               | 18 ms               | 1.01           | ≤ old × 1.10 and < 100 ms                    | pass               |
| 500-token picker open and filter | 500-token picker: open                                              | not yet measurable  | not yet measurable  | —              | not yet measurable  | not yet measurable  | —              | each ≤ old × 1.10                            | not yet measurable |
|                                  | 500-token picker: filter                                            | not yet measurable  | not yet measurable  | —              | not yet measurable  | not yet measurable  | —              |                                              |                    |
| 20 mount/remove cycles           | 20 mount/remove cycles: heap after the last mount ÷ after the first | not yet measurable  | not yet measurable  | —              | not yet measurable  | not yet measurable  | —              | heap ≤ first mount × 1.10, no detached roots | not yet measurable |
|                                  | 20 mount/remove cycles: detached widget roots (worst run)           | not yet measurable  | not yet measurable  | —              | not yet measurable  | not yet measurable  | —              |                                              |                    |
| 5 stake flows' heap growth       | 5 stake flows: heap growth                                          | not yet measurable  | not yet measurable  | —              | not yet measurable  | not yet measurable  | —              | ≤ old × 1.10                                 | not yet measurable |

Not yet measurable, with what the warm-up run hit:

- Old widget: not run (Earn ready; 500-token picker: open; 500-token picker: filter; 20 mount/remove cycles: heap after the last mount ÷ after the first; 20 mount/remove cycles: detached widget roots (worst run); 5 stake flows: heap growth; Page transition: Earn → Review; Frame height: mount until settled).
- New widget: not run (Earn ready; 500-token picker: open; 500-token picker: filter; 20 mount/remove cycles: heap after the last mount ÷ after the first; 20 mount/remove cycles: detached widget roots (worst run); 5 stake flows: heap growth; Page transition: Earn → Review; Frame height: mount until settled).

### Recorded only

| Measure                           | Old widget (pass 1) | New widget (pass 1) | Old widget (pass 2) | New widget (pass 2) |
| --------------------------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| Page transition: Earn → Review    | not yet measurable  | not yet measurable  | not yet measurable  | not yet measurable  |
| Frame height: mount until settled | not yet measurable  | not yet measurable  | not yet measurable  | not yet measurable  |

### Pass to pass

Moved by 5% or more: New widget Amount typing, worst of 10 keystrokes.

| Widget     | Measure                               | Pass 1 | Pass 2 | Difference |
| ---------- | ------------------------------------- | ------ | ------ | ---------- |
| Old widget | Amount typing, worst of 10 keystrokes | 17 ms  | 18 ms  | 4.9%       |
| New widget | Amount typing, worst of 10 keystrokes | 17 ms  | 18 ms  | 6.1%       |

## Run: page WalletConnect client

2026-12-10, commit `e2a762f47a` on `yw/34b-walletconnect-page-client`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 4.4 → 5.5.

### Gates

| Gate                   | Measure                                                             | Old widget (recorded) | Widget (pass 1) | ratio (pass 1) | Widget (pass 2) | ratio (pass 2) | Limit                                        | Status |
| ---------------------- | ------------------------------------------------------------------- | --------------------- | --------------- | -------------- | --------------- | -------------- | -------------------------------------------- | ------ |
| 20 mount/remove cycles | 20 mount/remove cycles: heap after the last mount ÷ after the first | —                     | × 1.249         | —              | × 1.250         | —              | heap ≤ first mount × 1.10, no detached roots | fail   |
|                        | 20 mount/remove cycles: detached widget roots (worst run)           | —                     | 0               | —              | 0               | —              |                                              |        |

### Pass to pass

Every median measured in both passes moved by under 5%.

| Measure                                                             | Pass 1  | Pass 2  | Difference |
| ------------------------------------------------------------------- | ------- | ------- | ---------- |
| 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.249 | × 1.250 | 0.1%       |
| 20 mount/remove cycles: detached widget roots (worst run)           | 0       | 0       | 0.0%       |

### Mount/remove: WalletConnect per mount (issue 34)

Written by hand; a rerun with this label replaces it. The same bare host page,
4× throttling, 30 cycles of mount, 1.5 s, remove, then heap after two forced
collections and the listeners for `relayer_message` on WalletConnect's
page-wide `clientTwo` core (one per SignClient engine on that core). Base is
`c2b24fd951` (`feat/yield-widget`); each figure is the mean of two runs,
which differed by 0.05 MB at most.

| After remove | Base: heap | Base: SignClients | This run: heap | This run: SignClients |
| ------------ | ---------- | ----------------- | -------------- | --------------------- |
| 1            | 17.36 MB   | 2                 | 17.36 MB       | 2                     |
| 10           | 21.03 MB   | 11                | 20.71 MB       | 2                     |
| 20           | 21.64 MB   | 21                | 21.15 MB       | 2                     |
| 30           | 22.11 MB   | 31                | 21.48 MB       | 2                     |

- Each mount no longer adds an EVM provider and SignClient: the page's
  (`walletConnectPageClients`) serves every mount, so the count stays at the
  first mount's (the EVM provider's SignClient and the non-EVM protocol's).
  The heap after 30 cycles is 0.6 MB lower, and the ratio above went from
  × 1.28 (run "after the removal leak fix") to × 1.25.
- WalletConnect was about 0.015 MB of the growth per cycle from cycle 10
  on, not the 0.05 MB estimated in run "after the removal leak fix". The
  rest (0.044 MB per cycle from 10 to 20, 0.033 MB from 20 to 30, slowing)
  is not WalletConnect's and is not broken down here. Most of the × 1.25 is
  still the first cycles' JIT warm-up described there.

## Run: absolute budgets

2026-12-10, commit `875258c1b8` on `chore/perf-budgets-regions`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 20.7 → 12.3.

### Gates

| Gate                             | Measure                                                             | Budget    | Widget (pass 1) | Widget (pass 2) | Status |
| -------------------------------- | ------------------------------------------------------------------- | --------- | --------------- | --------------- | ------ |
| Earn ready                       | Earn ready                                                          | ≤ 1300 ms | 1349 ms         | 1365 ms         | fail   |
| Amount typing                    | Amount typing, worst of 10 keystrokes                               | ≤ 25 ms   | 20 ms           | 18 ms           | pass   |
| 500-token picker open and filter | 500-token picker: open                                              | ≤ 80 ms   | 75 ms           | 68 ms           | pass   |
|                                  | 500-token picker: filter                                            | ≤ 30 ms   | 19 ms           | 20 ms           |        |
| 20 mount/remove cycles           | 20 mount/remove cycles: heap after the last mount ÷ after the first | ≤ × 1.300 | × 1.248         | × 1.256         | pass   |
|                                  | 20 mount/remove cycles: detached widget roots (worst run)           | ≤ 0       | 0               | 0               |        |
| 5 stake flows' heap growth       | 5 stake flows: heap growth                                          | ≤ 8.00 MB | 6.23 MB         | 6.38 MB         | pass   |

### Recorded only

| Measure                           | Widget (pass 1) | Widget (pass 2) |
| --------------------------------- | --------------- | --------------- |
| Page transition: Earn → Review    | 464 ms          | 467 ms          |
| Frame height: mount until settled | 2152 ms         | 2148 ms         |

### Pass to pass

Moved by 5% or more: Amount typing, worst of 10 keystrokes; 500-token picker: open.

| Measure                                                             | Pass 1  | Pass 2  | Difference |
| ------------------------------------------------------------------- | ------- | ------- | ---------- |
| Earn ready                                                          | 1349 ms | 1365 ms | 1.1%       |
| Amount typing, worst of 10 keystrokes                               | 20 ms   | 18 ms   | 6.4%       |
| 500-token picker: open                                              | 75 ms   | 68 ms   | 9.0%       |
| 500-token picker: filter                                            | 19 ms   | 20 ms   | 4.2%       |
| 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.248 | × 1.256 | 0.7%       |
| 20 mount/remove cycles: detached widget roots (worst run)           | 0       | 0       | 0.0%       |
| 5 stake flows: heap growth                                          | 6.23 MB | 6.38 MB | 2.4%       |
| Page transition: Earn → Review                                      | 464 ms  | 467 ms  | 0.6%       |
| Frame height: mount until settled                                   | 2152 ms | 2148 ms | 0.2%       |

## Sign-offs

A gate is loosened only with the developer's sign-off, recorded here (spec §8).

- 2026-12-11, 20 mount/remove cycles: the developer accepted the heap after
  the last mount at × 1.25 of the first (run "page WalletConnect client":
  × 1.249 and × 1.250, 0 detached roots), over spec §8's × 1.10. Most of it
  is V8's JIT warming up and other page-wide state the widget does not own
  (runs "after the removal leak fix" and "page WalletConnect client"). The
  gate's budget is now × 1.30 (× 1.25 and a 0.05 noise margin) with 0
  detached roots.
