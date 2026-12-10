import { defineConfig } from "vitest/config";

// Node tests; the directive's browser tests run through `ng test`.
export default defineConfig({
  test: {
    include: ["tests/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
  },
});
