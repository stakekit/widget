import type { KnipConfig } from "knip";

export default {
  entry: ["vite/*.ts!", "tests/**/*.test.ts", "tests/package-types/*.ts"],
  project: [
    "src/**/*.ts!",
    "scripts/**/*.{ts,mts}",
    "tests/**/*.ts",
    "vite/**/*.ts!",
  ],
  // The Effect language service runs inside effect-tsgo, configured in
  // tsconfig.json.
  ignoreDependencies: ["@effect/language-service"],
} satisfies KnipConfig;
