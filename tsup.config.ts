// tsup.config.ts
import { defineConfig } from "tsup";

export default defineConfig({
  // Every source module is built on its own so existing deep imports keep
  // working; tests are not part of the package.
  entry: ["src/**/*.ts", "!src/tests/**"],
  // CommonJS (.js) for require(), ES modules (.mjs) for import
  format: ["cjs", "esm"],
  dts: true, // emits .d.ts (CommonJS) and .d.mts (ES module) declarations
  clean: true,
});
