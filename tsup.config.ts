// tsup.config.ts
import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  // CommonJS (.js) for require(), ES modules (.mjs) for import
  format: ["cjs", "esm"],
  dts: true, // emits .d.ts (CommonJS) and .d.mts (ES module) declarations
  clean: true,
});
