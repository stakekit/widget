import type { KnipConfig } from "knip";

export default {
  entry: [
    "vite/*.ts!",
    // `@stakekit/widget/react`: declarations only, so no build entry reads it.
    "src/react.ts!",
    "tests/**/*.test.ts",
    "tests/package-types/*.{ts,tsx}",
    // Copied with the journeys (02); the Query and Play tests of later issues
    // read the rest of them.
    "tests/fixtures/*.ts",
    "tests/mocks/*.ts",
  ],
  project: [
    "src/**/*.ts!",
    // The Design System's Cases: read by the Case test and the playground's
    // gallery, never by an entry.
    "!src/ui/**/*.cases.ts!",
    "!src/ui/{cases,case-samples}.ts!",
    "playground/**/*.ts",
    "scripts/**/*.{ts,mts}",
    "tests/**/*.ts",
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
