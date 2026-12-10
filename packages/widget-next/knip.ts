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
  ignoreIssues: {
    "src/generated/**": ["exports", "types"],
  },
  ignoreDependencies: [
    // The Effect language service runs inside effect-tsgo, configured in
    // tsconfig.json.
    "@effect/language-service",
    // `gen:api` runs the generator's `openapigen` binary.
    "@effect/openapi-generator",
  ],
} satisfies KnipConfig;
