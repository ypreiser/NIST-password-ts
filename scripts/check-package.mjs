// scripts/check-package.mjs
// Packs the library exactly as it would be published, installs the tarball
// into a throwaway project and checks that a strict TypeScript consumer
// compiles against it and that it runs. Run `npm run build` first.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = mkdtempSync(join(tmpdir(), "nist-password-validator-pack-"));
const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const fail = (message) => {
  console.error(`check-package: ${message}`);
  process.exitCode = 1;
};

try {
  // 1. Pack into the work directory and read the tarball's real contents
  run("npm", ["pack", "--ignore-scripts", "--pack-destination", work], root);
  const tarball = readdirSync(work).find((name) => name.endsWith(".tgz"));
  if (!tarball) throw new Error("npm pack produced no tarball");
  const files = run("tar", ["-tzf", join(work, tarball)], work)
    .split("\n")
    .filter(Boolean)
    .map((path) => path.replace(/^package\//, ""));
  for (const required of [
    "dist/index.js",
    "dist/index.d.ts",
    "dist/index.mjs",
    "dist/index.d.mts",
    "package.json",
    "README.md",
    "LICENSE",
  ]) {
    if (!files.includes(required)) fail(`tarball is missing ${required}`);
  }
  const unexpected = files.filter(
    (file) => file.startsWith("src/") || file.includes("/tests/") || file.endsWith(".test.js")
  );
  if (unexpected.length > 0) fail(`tarball contains ${unexpected.join(", ")}`);

  // 2. Install the tarball into an empty consumer project
  const consumer = join(work, "consumer");
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({ name: "consumer", version: "1.0.0", private: true })
  );
  run(
    "npm",
    ["install", join(work, tarball), "--ignore-scripts", "--no-audit", "--no-fund"],
    consumer
  );

  // 3. Strict TypeScript consumers must compile (TS7016 if declarations are
  //    missing): one resolving the package as CommonJS, one as an ES module.
  const consumerSource = `import validator, {
  validatePassword,
  PasswordValidator,
  lengthValidator,
  blocklistValidator,
  hibpValidator,
  type ValidationErrorCode,
  type ValidationOptions,
  type ValidationResult,
} from "nist-password-validator";

const blocklist = ["example"] as const;
// @ts-expect-error The deprecated callback has been removed
const removed: ValidationOptions = { customDistanceCalculator: () => 0 };
const options: ValidationOptions = { blocklist, minLength: 15, hibpCheck: false, errorLimit: 2 };
const viaFunction: Promise<ValidationResult> = validatePassword("example password", options);
const viaClass: Promise<ValidationResult> = new PasswordValidator(options).validate("example password");
const length: ValidationResult = lengthValidator("example password", 8, 64);
const blocked: ValidationResult = blocklistValidator("example", blocklist);
const codes: ValidationErrorCode[] = length.errorCodes;
const breach: Promise<ValidationResult> = hibpValidator("example password");

// The declarations must be real types, not an implicit "any"
// @ts-expect-error minLength is a number
const wrong: ValidationOptions = { minLength: "15" };

// The default export carries the same API as the named exports
const viaDefault: Promise<ValidationResult> = validator.validatePassword("example password", options);
const sameFunction: typeof validatePassword = validator.validatePassword;

export { viaFunction, viaClass, length, blocklist, breach, wrong, viaDefault, sameFunction };
`;
  const tsc = join(root, "node_modules/typescript/bin/tsc");
  const compile = (file, compilerOptions) => {
    writeFileSync(join(consumer, file), consumerSource);
    const config = `tsconfig.${file}.json`;
    writeFileSync(
      join(consumer, config),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: "ES2022",
          types: [],
          skipLibCheck: false,
          ...compilerOptions,
        },
        files: [file],
      })
    );
    run(process.execPath, [tsc, "-p", config], consumer);
  };
  // .cts is CommonJS and .mts is an ES module under Node16 resolution, so these
  // exercise the "require" and "import" conditions of the exports map.
  compile("consumer.cts", { module: "Node16", moduleResolution: "Node16" });
  compile("consumer.mts", { module: "Node16", moduleResolution: "Node16" });
  compile("consumer.ts", { module: "ESNext", moduleResolution: "Bundler" });

  // 4. The installed package must load and work at runtime, both ways
  const expected = '[[false,["TOO_SHORT"]],[true,[]]]';
  const body = `Promise.all([
    lib.validatePassword("short", { hibpCheck: false }),
    new lib.PasswordValidator({ hibpCheck: false }).validate("a long enough passphrase"),
  ]).then((results) => console.log(JSON.stringify(results.map((r) => [r.isValid, r.errorCodes]))));`;
  const viaRequire = run(
    process.execPath,
    ["-e", `const lib = require("nist-password-validator"); ${body}`],
    consumer
  ).trim();
  if (viaRequire !== expected) fail(`unexpected require() result ${viaRequire}`);
  const viaImport = run(
    process.execPath,
    ["--input-type=module", "-e", `import * as lib from "nist-password-validator"; ${body}`],
    consumer
  ).trim();
  if (viaImport !== expected) fail(`unexpected import result ${viaImport}`);
  // A default import must keep working for ES module consumers, and require()
  // must still return the named functions directly
  const viaDefaultImport = run(
    process.execPath,
    ["--input-type=module", "-e", `import lib from "nist-password-validator"; ${body}`],
    consumer
  ).trim();
  if (viaDefaultImport !== expected) fail(`unexpected default import result ${viaDefaultImport}`);
  const requireShape = run(
    process.execPath,
    [
      "-e",
      `const lib = require("nist-password-validator");
       console.log(typeof lib.validatePassword, typeof lib.default.validatePassword);`,
    ],
    consumer
  ).trim();
  if (requireShape !== "function function") fail(`unexpected require() shape ${requireShape}`);

  // 5. Neither module format exposes internal paths.
  run(
    process.execPath,
    [
      "--input-type=module", "-e",
      `import assert from "node:assert/strict";
       import { createRequire } from "node:module";
       const require = createRequire(import.meta.url);
       const path = "nist-password-validator/dist/validators/lengthValidator.js";
       const blocked = { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" };
       assert.throws(() => require(path), blocked);
       await assert.rejects(import(path), blocked);`,
    ],
    consumer
  );

  if (!process.exitCode) {
    console.log(`check-package: ok (${files.length} files; CommonJS and ES module types and runtime verified)`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
