import type { KnipConfig } from "knip";

export default {
  entry: [
    "src/index.ts!",
    "src/define.ts!",
    "vite/*.ts!",
    "tests/**/*.test.ts",
  ],
  project: [
    "src/**/*.ts!",
    "scripts/**/*.{ts,mts}",
    "tests/**/*.ts",
    "vite/**/*.ts!",
  ],
} satisfies KnipConfig;
