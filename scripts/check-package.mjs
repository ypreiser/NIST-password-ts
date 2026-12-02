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
  for (const required of ["dist/index.js", "dist/index.d.ts", "package.json", "README.md"]) {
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

  // 3. A strict TypeScript consumer must compile (TS7016 if declarations are missing)
  writeFileSync(
    join(consumer, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        target: "ES2022",
        module: "Node16",
        moduleResolution: "Node16",
        types: [],
        skipLibCheck: false,
      },
      files: ["consumer.ts"],
    })
  );
  writeFileSync(
    join(consumer, "consumer.ts"),
    `import {
  validatePassword,
  PasswordValidator,
  lengthValidator,
  blocklistValidator,
  hibpValidator,
  type ValidationOptions,
  type ValidationResult,
} from "nist-password-validator";

const options: ValidationOptions = { minLength: 15, hibpCheck: false, errorLimit: 2 };
const viaFunction: Promise<ValidationResult> = validatePassword("example password", options);
const viaClass: Promise<ValidationResult> = new PasswordValidator(options).validate("example password");
const length: ValidationResult = lengthValidator("example password", 8, 64);
const blocklist: { isValid: boolean; errors: string[] } = blocklistValidator("example", ["example"]);
const breach: Promise<ValidationResult> = hibpValidator("example password");

// The declarations must be real types, not an implicit "any"
// @ts-expect-error minLength is a number
const wrong: ValidationOptions = { minLength: "15" };

export { viaFunction, viaClass, length, blocklist, breach, wrong };
`
  );
  run(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", consumer], consumer);

  // 4. The installed package must load and work at runtime
  const output = run(
    process.execPath,
    [
      "-e",
      `const lib = require("nist-password-validator");
       Promise.all([
         lib.validatePassword("short", { hibpCheck: false }),
         new lib.PasswordValidator({ hibpCheck: false }).validate("a long enough passphrase"),
       ]).then((results) => console.log(JSON.stringify(results.map((r) => r.isValid))));`,
    ],
    consumer
  ).trim();
  if (output !== "[false,true]") fail(`unexpected runtime result ${output}`);

  if (!process.exitCode) {
    console.log(`check-package: ok (${files.length} files, types and runtime verified)`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
