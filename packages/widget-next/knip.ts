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
    // The Leave Confirmation dialog (15) until the wallet header (14) or
    // Steps (20) asks with it; drop this entry then.
    "src/features/leave-confirmation/views.ts!",
    // The pending-approvals notice (16) until Steps (19, 20) shows it; drop
    // this entry then.
    "src/features/preferences/views.ts!",
    // The wallet's connect actions and chain picker slot (14) until the
    // pages (17, 21, 28) place them; drop this entry then.
    "src/features/wallet/views.ts!",
    "src/features/wallet/index.ts!",
    // The Earn, yield entry, yield presentation and yield summary models
    // copied unchanged (17) hold what the Earn intake and campaigns (18),
    // position details (22) and the Dashboard Earn (28) read; Earn's own
    // helpers left unread go with them. Narrow these entries as those land.
    "src/features/earn/model/earn-selection/*.ts!",
    "src/features/earn/model/earn-page.ts!",
    "src/features/earn/components/earn-reads.ts!",
    "src/features/earn/{index,views}.ts!",
    "src/features/yield-entry/model/*.ts!",
    "src/features/yield-presentation/{index,model/*}.ts!",
    "src/features/yield-summary/{index,views,model/*}.ts!",
    "src/features/yield-summary/components/yield-risk.ts!",
    "src/features/widget-instance/{index,model/token-logo}.ts!",
    // The Borrow models Borrow II (26) and the Borrow Transaction Flow (27)
    // read; drop these entries then.
    "src/features/borrow-transaction-flow/index.ts!",
    "src/features/borrow-transaction-flow/model/review.ts!",
    "src/features/borrow/action-preparation/index.ts!",
    "src/features/borrow/action-preparation/model/action-context.ts!",
    // Portfolio's views (21) until Position Details (22) places the position
    // page header, and its pages until the Dashboard Layout (28) mounts the
    // Manage page; drop these entries then.
    "src/features/portfolio/views.ts!",
    "src/features/portfolio/pages.ts!",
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
