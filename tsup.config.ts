// tsup.config.ts
import { defineConfig } from "tsup";

export default defineConfig({
  // Every source module is built on its own so existing deep imports keep
  // working; tests are not part of the package.
  entry: ["src/**/*.ts", "!src/tests/**"],
  format: ["cjs"],
  dts: true, // emit .d.ts files; package.json "types" points at dist/index.d.ts
  clean: true,
});
