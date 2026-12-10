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
    // wagmi's `walletConnect` connector imports it as an optional peer;
    // `optionalPeerDependenciesPlugin` fails the build without it.
    "@walletconnect/ethereum-provider",
  ],
} satisfies KnipConfig;
