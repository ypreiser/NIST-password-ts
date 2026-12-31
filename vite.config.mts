// vite.config.mts
import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    outDir: "dist",
  },
  test: {
    include: ["src/tests/**/*.test.ts", "src/tests/**/*.spec.ts"],
    // Teaches `toEqual` to compare results that leave `issues` out
    setupFiles: ["src/tests/resultEquality.ts"],
    coverage: {
      provider: "istanbul",
      reporter: ["text", "html"],
    },
  },
});
