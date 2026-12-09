import type { KnipConfig } from "knip";

export default {
  entry: [
    "vite/*.ts!",
    "tests/**/*.test.ts",
    "tests/package-types/*.ts",
    // Copied with the journeys (02); the Query and Play tests of later issues
    // read the rest of them.
    "tests/fixtures/*.ts",
    "tests/mocks/*.ts",
    // `#journey-adapter` resolves to it in the journeys-legacy project only.
    "tests/journeys/support/legacy/adapter.tsx",
    // The rich-error opt-in (12) until the first Feature component opts in
    // (15, 17); drop this entry then.
    "src/queries/rich-error.ts!",
    // `trackPage` (15) until the first page reports its view (17); drop this
    // entry then.
    "src/features/tracking/views.ts!",
    // The Leave Confirmation dialog (15) until the wallet header (14) or
    // Steps (20) asks with it; drop this entry then.
    "src/features/leave-confirmation/views.ts!",
    // The pending-approvals notice (16) until Steps (19, 20) shows it; drop
    // this entry then.
    "src/features/preferences/views.ts!",
    // The wallet's header controls, connect actions and chain picker slot
    // (14) until the Layout headers (15, 28) and the pages (17, 21, 28)
    // place them; drop these entries then.
    "src/features/wallet/views.ts!",
    "src/features/wallet/index.ts!",
  ],
  project: [
    "src/**/*.ts!",
    // The Design System's Cases: read by the Case test and the playground's
    // gallery, never by an entry.
    "!src/ui/**/*.cases.ts!",
    "!src/ui/{cases,case-samples}.ts!",
    "playground/**/*.ts",
    "scripts/**/*.{ts,mts}",
    "tests/**/*.{ts,tsx}",
    "vite/**/*.ts!",
  ],
  // The Effect language service runs inside effect-tsgo, configured in
  // tsconfig.json.
  ignoreDependencies: ["@effect/language-service"],
} satisfies KnipConfig;
