# Performance

`mise run perf:compare` writes this file (spec §8,
`scripts/perf/compare.ts`); edit only the sign-offs. It builds both packages,
serves each widget with the journeys' MSW fixtures and a 500-token wallet
(`scripts/perf/scenario.ts`), and drives Chromium with 4× CPU
throttling over the DevTools Protocol.

- **Earn ready:** the compact playground without a wallet, from navigation
  start until Earn's call-to-action ("Connect wallet") is enabled with a token
  preselected. Neither playground exposes the moment it attaches the widget
  without instrumentation, so both are timed from navigation start.
- **Amount typing:** the compact playground with its scripted wallet; for each
  of the keystrokes `1234567890` in the amount field, keydown until the
  field shows the amount and its USD value; the worst keystroke counts.
- **500-token picker:** the same page; the click on the token until the
  picker's first row is visible, and the filter's last keystroke until the
  list shows only the matching tokens.
- **Mount/remove:** a bare host page per widget (the old `renderSKWidget`
  bundle, the new `/define` entry; the old playground cannot remove its
  widget): 20 cycles of mount until the mount animation completes, then
  remove; heap after the last mount over heap after the first, and widget
  roots (`[data-sk-root]`) left in the heap after the last remove.
- **Stake flows:** the scripted-wallet page; heap growth over 5 stakes of
  1 ETH, Earn ready to Earn ready.
- **Recorded only:** Earn → Review (the call-to-action's click until Review's
  Confirm is enabled, first stake) and the frame's mount (its first size until
  its height last changed, Earn ready page).

Times are DOM conditions on the journeys' test ids, observed by an injected
`MutationObserver` with `performance.now()` (`scripts/perf/page-probe.ts`);
heap is used JS and DOM heap after forced garbage collection. Each measure has
a warm-up run per widget, then rounds that run each widget once per pass, so
both widgets and both passes share the machine's load as it changes; the two
passes show how steady each median is (the issue allows under 5%).

## Run: after the Design System

2026-12-09, commit `de9fea3a9d` on `yw/11-perf`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 4.7 → 3.0.

### Gates

| Gate                             | Measure                                                             | Old widget (pass 1) | widget-next (pass 1) | ratio (pass 1) | Old widget (pass 2) | widget-next (pass 2) | ratio (pass 2) | Limit                                        | Status             |
| -------------------------------- | ------------------------------------------------------------------- | ------------------- | -------------------- | -------------- | ------------------- | -------------------- | -------------- | -------------------------------------------- | ------------------ |
| Earn ready                       | Earn ready                                                          | 1459 ms             | not yet measurable   | —              | 1473 ms             | not yet measurable   | —              | ≤ old × 1.10                                 | not yet measurable |
| Amount typing                    | Amount typing, worst of 10 keystrokes                               | 17 ms               | not yet measurable   | —              | 17 ms               | not yet measurable   | —              | ≤ old × 1.10 and < 100 ms                    | not yet measurable |
| 500-token picker open and filter | 500-token picker: open                                              | 82 ms               | not yet measurable   | —              | 92 ms               | not yet measurable   | —              | each ≤ old × 1.10                            | not yet measurable |
|                                  | 500-token picker: filter                                            | 36 ms               | not yet measurable   | —              | 35 ms               | not yet measurable   | —              |                                              |                    |
| 20 mount/remove cycles           | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.791             | × 2.307              | 1.29           | × 1.798             | × 2.307              | 1.28           | heap ≤ first mount × 1.10, no detached roots | fail               |
|                                  | 20 mount/remove cycles: detached widget roots (worst run)           | 1                   | 20                   | 20.00          | 0                   | 20                   | —              |                                              |                    |
| 5 stake flows' heap growth       | 5 stake flows: heap growth                                          | 7.19 MB             | not yet measurable   | —              | 7.77 MB             | not yet measurable   | —              | ≤ old × 1.10                                 | not yet measurable |

Not yet measurable, with what the warm-up run hit:

- widget-next: EarnReady never held within 30 s (Earn ready; Frame height: mount until settled).
- widget-next: EarnReadyWithWallet never held within 30 s (Amount typing, worst of 10 keystrokes; 500-token picker: open; 500-token picker: filter; 5 stake flows: heap growth; Page transition: Earn → Review).

### Recorded only

| Measure                           | Old widget (pass 1) | widget-next (pass 1) | Old widget (pass 2) | widget-next (pass 2) |
| --------------------------------- | ------------------- | -------------------- | ------------------- | -------------------- |
| Page transition: Earn → Review    | 350 ms              | not yet measurable   | 351 ms              | not yet measurable   |
| Frame height: mount until settled | 2051 ms             | not yet measurable   | 2046 ms             | not yet measurable   |

### Pass to pass

Moved by 5% or more: Old widget 500-token picker: open; Old widget 20 mount/remove cycles: detached widget roots (worst run); Old widget 5 stake flows: heap growth.

| Widget      | Measure                                                             | Pass 1  | Pass 2  | Difference |
| ----------- | ------------------------------------------------------------------- | ------- | ------- | ---------- |
| Old widget  | Earn ready                                                          | 1459 ms | 1473 ms | 1.0%       |
| Old widget  | Amount typing, worst of 10 keystrokes                               | 17 ms   | 17 ms   | 0.6%       |
| Old widget  | 500-token picker: open                                              | 82 ms   | 92 ms   | 11.9%      |
| Old widget  | 500-token picker: filter                                            | 36 ms   | 35 ms   | 5.0%       |
| Old widget  | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.791 | × 1.798 | 0.4%       |
| Old widget  | 20 mount/remove cycles: detached widget roots (worst run)           | 1       | 0       | 100.0%     |
| Old widget  | 5 stake flows: heap growth                                          | 7.19 MB | 7.77 MB | 8.0%       |
| Old widget  | Page transition: Earn → Review                                      | 350 ms  | 351 ms  | 0.2%       |
| Old widget  | Frame height: mount until settled                                   | 2051 ms | 2046 ms | 0.2%       |
| widget-next | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 2.307 | × 2.307 | 0.0%       |
| widget-next | 20 mount/remove cycles: detached widget roots (worst run)           | 20      | 20      | 0.0%       |

## Run: after Earn

2026-12-09, commit `e3195e91c6` on `yw/17b-earn`; Chromium 159.0.8154.6, 4× CPU throttling; median of 10 runs per pass, 2 passes on the same builds; load average 6.3 → 3.6.

### Gates

| Gate                             | Measure                                                             | Old widget (pass 1) | widget-next (pass 1) | ratio (pass 1) | Old widget (pass 2) | widget-next (pass 2) | ratio (pass 2) | Limit                                        | Status             |
| -------------------------------- | ------------------------------------------------------------------- | ------------------- | -------------------- | -------------- | ------------------- | -------------------- | -------------- | -------------------------------------------- | ------------------ |
| Earn ready                       | Earn ready                                                          | 1207 ms             | 1182 ms              | 0.98           | 1160 ms             | 1188 ms              | 1.02           | ≤ old × 1.10                                 | pass               |
| Amount typing                    | Amount typing, worst of 10 keystrokes                               | 20 ms               | 107 ms               | 5.51           | 19 ms               | 112 ms               | 5.85           | ≤ old × 1.10 and < 100 ms                    | fail               |
| 500-token picker open and filter | 500-token picker: open                                              | 73 ms               | 146 ms               | 2.00           | 74 ms               | 149 ms               | 2.01           | each ≤ old × 1.10                            | fail               |
|                                  | 500-token picker: filter                                            | 32 ms               | 89 ms                | 2.79           | 32 ms               | 93 ms                | 2.91           |                                              |                    |
| 20 mount/remove cycles           | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.794             | × 2.695              | 1.50           | × 1.794             | × 2.686              | 1.50           | heap ≤ first mount × 1.10, no detached roots | fail               |
|                                  | 20 mount/remove cycles: detached widget roots (worst run)           | 0                   | 20                   | —              | 0                   | 20                   | —              |                                              |                    |
| 5 stake flows' heap growth       | 5 stake flows: heap growth                                          | 7.74 MB             | not yet measurable   | —              | 7.70 MB             | not yet measurable   | —              | ≤ old × 1.10                                 | not yet measurable |

Not yet measurable, with what the warm-up run hit:

- widget-next: Button never held within 30 s (5 stake flows: heap growth; Page transition: Earn → Review).

### Recorded only

| Measure                           | Old widget (pass 1) | widget-next (pass 1) | Old widget (pass 2) | widget-next (pass 2) |
| --------------------------------- | ------------------- | -------------------- | ------------------- | -------------------- |
| Page transition: Earn → Review    | 359 ms              | not yet measurable   | 360 ms              | not yet measurable   |
| Frame height: mount until settled | 2066 ms             | 2152 ms              | 2069 ms             | 2147 ms              |

### Pass to pass

Every median measured in both passes moved by under 5%.

| Widget      | Measure                                                             | Pass 1  | Pass 2  | Difference |
| ----------- | ------------------------------------------------------------------- | ------- | ------- | ---------- |
| Old widget  | Earn ready                                                          | 1207 ms | 1160 ms | 3.9%       |
| Old widget  | Amount typing, worst of 10 keystrokes                               | 20 ms   | 19 ms   | 1.5%       |
| Old widget  | 500-token picker: open                                              | 73 ms   | 74 ms   | 1.0%       |
| Old widget  | 500-token picker: filter                                            | 32 ms   | 32 ms   | 0.3%       |
| Old widget  | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 1.794 | × 1.794 | 0.0%       |
| Old widget  | 20 mount/remove cycles: detached widget roots (worst run)           | 0       | 0       | 0.0%       |
| Old widget  | 5 stake flows: heap growth                                          | 7.74 MB | 7.70 MB | 0.6%       |
| Old widget  | Page transition: Earn → Review                                      | 359 ms  | 360 ms  | 0.3%       |
| Old widget  | Frame height: mount until settled                                   | 2066 ms | 2069 ms | 0.2%       |
| widget-next | Earn ready                                                          | 1182 ms | 1188 ms | 0.5%       |
| widget-next | Amount typing, worst of 10 keystrokes                               | 107 ms  | 112 ms  | 4.6%       |
| widget-next | 500-token picker: open                                              | 146 ms  | 149 ms  | 1.5%       |
| widget-next | 500-token picker: filter                                            | 89 ms   | 93 ms   | 4.6%       |
| widget-next | 20 mount/remove cycles: heap after the last mount ÷ after the first | × 2.695 | × 2.686 | 0.3%       |
| widget-next | 20 mount/remove cycles: detached widget roots (worst run)           | 20      | 20      | 0.0%       |
| widget-next | Frame height: mount until settled                                   | 2152 ms | 2147 ms | 0.2%       |

## Sign-offs

A gate is loosened only with the developer's sign-off, recorded here (spec §8).
