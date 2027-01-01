/**
 * Fails when the `/define` entry's initial JavaScript download outgrows its
 * budget (spec §8): the gzip size of `dist/yield-widget.js` and every chunk it
 * imports statically, which is also what a CDN host loads.
 *
 * The budget sits a few percent above the measured size, so it catches a new
 * eager dependency rather than ordinary growth. When an increase is intended,
 * raise it in the same change and say why. Cutover gate: 0.95 MB.
 *
 * Run via `pnpm check:bundle-size` after `build:package`; part of `build`.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { packageRoot } from "../paths.ts";
import { entryLoadFiles, readManifest } from "./entry-load.ts";

// Measured on 2026-12-09 at 0.472 MB gzip (0.103 MB in issue 04): the root
// now provides every per-instance service (issue 05), so the static closure
// holds the API services, i18next with the bundled translations, and the
// wallet and Transaction Workflow services with wagmi and viem. The wallet
// SDKs stay lazy, as today. Raised on 2026-12-09 from 0.490 MB, measured at
// 0.489 MB: the Design System foundations (issue 07: color schemes,
// Appearance Presets and their color derivation, the theme root, the
// primitives and the icon set's path data) added 0.012 MB to the frame
// every Widget Instance renders. Raised on 2026-12-09 from 0.505 MB,
// measured at 0.511 MB: the Layouts now draw the real `WidgetFrame` around a
// `PageTransition` (issue 10), and the notices `EmptyState`/`ErrorState`.
// Raised on 2026-12-09 from 0.525 MB, measured at 0.547 MB: the widget shell
// (issue 15) renders the global modals (help dialog, geo-block notice, rich
// error dialog: kit Dialog and Drawer), the Compact tabs (kit Tabs), the
// header and the mount animation's reveal gate in every Widget Instance.
// Raised on 2026-12-09 from 0.560 MB, measured at 0.698 MB: the Features in
// the initial closure (wallet 14, compact Earn 17, Portfolio 21, position
// details 22, Borrow entry and market position 25–26, with their copied
// models) and the buffer/crypto/stream polyfills Solana and TON need
// (0.008 MB). Raised on 2026-12-10 from 0.750 MB, measured at
// 0.769 MB: Activity and the continuation (24), position actions and the
// deep-link coordinator (23), and the Borrow flow (27). Raised on 2026-12-31
// from 0.790 MB, measured at 0.793 MB: Effect 4.2.3's kit and runtime; and
// from 0.800 MB, measured at 0.802 MB: Raw External Providers. Back to 0.800 MB,
// measured at 0.796 MB, without Ledger Live. Still under the 0.95 MB cutover
// gate (spec §8).
const budget = { entry: "src/define.ts", maxGzipBytes: 800_000 } as const;

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(3)} MB`;
const read = (file: string) => readFile(join(packageRoot, "dist", file));

const manifest = await readManifest(async (file) =>
  (await read(file)).toString("utf8")
);
const files = [...entryLoadFiles(manifest, budget.entry)];
const sizes = await Promise.all(
  files.map(async (file) => gzipSync(await read(file)).byteLength)
);
const total = sizes.reduce((sum, size) => sum + size, 0);
const summary = `/define: ${String(files.length)} files, ${megabytes(total)} gzip (budget ${megabytes(budget.maxGzipBytes)})`;

if (total > budget.maxGzipBytes) {
  process.exitCode = 1;
  const largest = files
    .map((file, index) => ({ file, size: sizes[index] ?? 0 }))
    .sort((a, b) => b.size - a.size)
    .slice(0, 5)
    .map(({ file, size }) => `  ${megabytes(size)}  ${file}`);
  console.error(
    [`${summary} is over budget. Largest files:`, ...largest].join("\n")
  );
} else {
  console.log(summary);
}
