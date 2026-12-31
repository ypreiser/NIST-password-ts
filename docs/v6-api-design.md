# v6 public API design

Status: proposal. Nothing here is implemented yet.

## Goals

- Configuration errors are found once, at startup, and never look like password errors.
- Callers act on codes and a status, never on English strings.
- "Could not check" is distinct from "rejected".
- Local rules are synchronous. Only the breach check is asynchronous.
- The library holds no state between calls and no module-wide state.
- The NIST whole-password comparison and the stricter substring policy are separate options.

## Package

| Item | v6 |
|---|---|
| Node.js | 22 or later |
| Formats | ES module and CommonJS, one entry point each |
| Imports | Root only: `nist-password-validator`. No `dist/*` deep imports |
| Exports | Named only. No default export |
| Dependencies | None |

```ts
export { createValidator, hibp, passwordLength, PasswordValidatorConfigError };
export type {
  ValidatorOptions, FuzzyOptions, PasswordValidator,
  CheckContext, ValidateContext,
  CheckResult, ValidationResult, ValidationError, ValidationErrorCode,
  BreachChecker, HibpOptions,
};
```

## Creating a validator

```ts
import { createValidator, hibp } from "nist-password-validator";

const validator = createValidator({
  minLength: 15,
  maxLength: 1024,
  blockedPasswords: topPasswords,          // whole-password comparison
  forbiddenTerms: ["acme", "acme corp"],  // substring comparison
  fuzzyMatching: false,
  breachCheck: hibp(),
});
```

```ts
type ValidatorOptions = {
  minLength?: number;                 // default 15
  maxLength?: number;                 // default 1024
  trimWhitespace?: boolean;           // default true
  unicodeNormalization?: "NFC" | "NFKC" | "NFKD" | false; // default "NFC"
  blockedPasswords?: Iterable<string>; // default none
  forbiddenTerms?: readonly string[]; // default none
  fuzzyMatching?: boolean | FuzzyOptions; // default false
  breachCheck?: BreachChecker | false;    // default hibp()
  breachCheckTimeoutMs?: number;          // default 5000
  onBreachCheckError?: (error: unknown) => void; // for logging; default none
};

type FuzzyOptions = {
  sensitivity?: number; // default 0.25: edits allowed as a share of the term length
  maxEdits?: number;    // default 5: upper bound on edits
};
```

`createValidator` validates every option and throws `PasswordValidatorConfigError` when any is invalid. The error lists every problem, not only the first:

```ts
class PasswordValidatorConfigError extends TypeError {
  issues: { option: string; message: string }[];
}
```

Configuration rules:

| Option | Rule |
|---|---|
| `minLength` | Integer, at least 1 |
| `maxLength` | Finite integer, at least `minLength` |
| `blockedPasswords` | Iterable of strings. Empty entries are ignored |
| `forbiddenTerms` | Array of strings, each at least 3 characters after normalization |
| `fuzzyMatching.sensitivity` | Number greater than 0, at most 1 |
| `fuzzyMatching.maxEdits` | Integer, at least 1 |
| `breachCheck` | A function, or `false` |
| `breachCheckTimeoutMs` | Integer from 1 to 2147483647 |
| Unknown keys | Rejected. This catches typos and v5 names such as `blocklist` and `hibpCheck` |

The validator is immutable. There is no `updateConfig` and no per-call option override; create another validator for another policy. The lists are normalized and indexed once, at creation.

The package ships no password list. `blockedPasswords` is supplied by the caller.

## Validator methods

```ts
type PasswordValidator = {
  check(password: string, context?: CheckContext): CheckResult;
  validate(password: string, context?: ValidateContext): Promise<ValidationResult>;
  normalize(password: string): string;
};

type CheckContext = { forbiddenTerms?: readonly string[] };
type ValidateContext = CheckContext & { signal?: AbortSignal };
```

### `check`: local rules, synchronous

Runs length, `blockedPasswords` and `forbiddenTerms`. It never touches the network and its status is never `"indeterminate"`. Use it for feedback while the user types.

### `validate`: local rules, then the breach check

Runs `check`. If the password is rejected locally, the breach check is skipped, so no hash prefix is sent for a password that is already refused. Otherwise it calls the breach checker.

When `signal` aborts, the lookup is cancelled and the promise rejects with `signal.reason`. This replaces `hibpDebounceMs`; debouncing belongs to the UI:

```ts
let controller: AbortController | undefined;

async function onInput(password: string) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  showLocal(validator.check(password));
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (signal.aborted) return;
  try {
    showFull(await validator.validate(password, { signal }));
  } catch (error) {
    if (!signal.aborted) throw error;
  }
}
```

### Per-call forbidden terms

Terms that differ per user (username, email, display name) are passed per call and are added to the configured terms:

```ts
validator.check(password, { forbiddenTerms: [user.name, user.email] });
```

Per-call terms are user data, so a term shorter than 3 characters is skipped instead of throwing. A term that is not a string throws `TypeError`.

### `normalize`: the form that is validated

`normalize(password)` applies `unicodeNormalization`, then trims when `trimWhitespace` is on. Every check (length, lists, breach) runs on this form and only this form.

The application should hash `validator.normalize(password)` at registration and at login, so the stored credential is the one that was validated. An application that stores the raw input instead should set `trimWhitespace: false` and `unicodeNormalization: false`, which makes `normalize` the identity.

The default, NFC, is the form the final SP 800-63B-4 (section 3.1.1.2) says verifiers should apply before hashing. The second public draft named NFKC or NFKD; those remain available for applications that already store passwords that way.

The result never contains the password in any form.

## Results

```ts
type CheckResult = {
  status: "ok" | "rejected";
  isValid: boolean;
  errors: ValidationError[];
};

type ValidationResult = {
  status: "ok" | "rejected" | "indeterminate";
  isValid: boolean; // true only when status is "ok"
  errors: ValidationError[];
};

type ValidationError =
  | { code: "INVALID_TYPE"; message: string }
  | { code: "EMPTY"; message: string }
  | { code: "TOO_SHORT"; min: number; message: string }
  | { code: "TOO_LONG"; max: number; message: string }
  | { code: "BLOCKED_PASSWORD"; message: string }
  | { code: "FORBIDDEN_TERM"; term: string; message: string }
  | { code: "BREACHED"; message: string }
  | { code: "BREACH_CHECK_UNAVAILABLE"; reason: "timeout" | "error"; message: string };

type ValidationErrorCode = ValidationError["code"];
```

`message` is a default English sentence. Applications that translate use `code` and the parameters.

### Status rules

| Situation | `status` | `isValid` |
|---|---|---|
| Every check that ran passed | `ok` | `true` |
| At least one rule rejected the password | `rejected` | `false` |
| Local rules passed and the breach check could not complete | `indeterminate` | `false` |

`isValid` fails closed. An application that prefers to accept passwords during a breach-service outage tests `status !== "rejected"` and makes that choice visibly in its own code.

### Evaluation order

1. A password that is not a string gives `INVALID_TYPE` alone.
2. Input longer than `maxLength` code points before normalization gives `TOO_LONG` alone. It is never normalized, scanned or hashed.
3. The password is normalized. An empty result gives `EMPTY` alone.
4. Length, `blockedPasswords` and `forbiddenTerms` all run, and every failure is reported: `TOO_SHORT` or `TOO_LONG`, then `BLOCKED_PASSWORD`, then one `FORBIDDEN_TERM` per matched term in configuration order followed by per-call order.
5. `validate` only: with no failure so far, the breach check runs and may add `BREACHED` or `BREACH_CHECK_UNAVAILABLE`.

There is no `errorLimit`. The local rules are cheap and bounded by `maxLength`, and the only expensive step is skipped after a local rejection.

### What throws

| Cause | Behaviour |
|---|---|
| Invalid configuration | `createValidator` throws `PasswordValidatorConfigError` |
| Invalid context (for example a non-string term) | `check` and `validate` throw `TypeError` |
| `signal` aborted | `validate` rejects with `signal.reason` |
| Any password value | Never throws. A result is returned |
| Breach checker failure | Never throws. `BREACH_CHECK_UNAVAILABLE` is returned |

## Matching rules

- **Length** is counted in Unicode code points of the normalized password.
- **List comparisons** (`blockedPasswords`, `forbiddenTerms`) use a matching form of the password and of each entry: NFKC, then case folding. This is internal to matching and independent of `unicodeNormalization`, so a full-width or ligature spelling of a listed word still matches. It never affects the length count, the breach check or what `normalize` returns.
- **`blockedPasswords`** compares the whole normalized password with each entry, ignoring case. This is the comparison SP 800-63B-4 specifies.
- **`forbiddenTerms`** rejects a password that contains a term, ignoring case. This is a stricter policy than NIST specifies and rejects passwords NIST would accept.
- **`fuzzyMatching`** applies to `forbiddenTerms` only. A term matches when some substring of the password is within the allowed number of edits (insertions, deletions, substitutions). The allowance is `min(floor(termLength * sensitivity), maxEdits)`; when that is 0, the term is matched exactly. `true` means the defaults.

## Breach checkers

```ts
type BreachChecker = (
  password: string,
  options: { signal: AbortSignal }
) => Promise<boolean>; // true when the password is known to be breached

type HibpOptions = {
  fetch?: typeof globalThis.fetch; // default globalThis.fetch
  baseUrl?: string;                // default "https://api.pwnedpasswords.com/range/"
};

function hibp(options?: HibpOptions): BreachChecker;
```

- A checker receives the normalized password. It resolves `true` or `false`, and throws when it cannot give an answer.
- The validator enforces `breachCheckTimeoutMs` on every checker and aborts the checker's signal at the deadline or when the caller's signal aborts.
- A thrown error or a timeout becomes `BREACH_CHECK_UNAVAILABLE`. The error is passed to `onBreachCheckError` and is never placed in the result.
- `hibp()` keeps the v5 behaviour: k-anonymity range request with padding, status exactly 200, strict `SUFFIX:COUNT` parsing. `baseUrl` must use `https:`.
- A checker is usable on its own: `await hibp()(password, { signal })`.

Custom checkers cover a self-hosted mirror, an offline data set and tests:

```ts
const validator = createValidator({ breachCheck: async () => false });
```

## `passwordLength`

```ts
function passwordLength(password: string): number; // Unicode code points
```

For character counters in a UI. It counts the string as given; pass `validator.normalize(password)` to count what the validator counts.

## Migration from v5

| v5 | v6 |
|---|---|
| `validatePassword(password, options)` | `createValidator(options).validate(password)` |
| `new PasswordValidator(options)` | `createValidator(options)` |
| `validator.updateConfig(...)`, per-call options | Create another validator |
| `errors: string[]` | `errors: { code, message, ... }[]` |
| Invalid options reported in `errors` | `createValidator` throws |
| `blocklist` | `forbiddenTerms` (substring), or `blockedPasswords` (whole password) |
| Fuzzy matching on by default | `fuzzyMatching: true` to keep it |
| `matchingSensitivity`, `maxEditDistance` | `fuzzyMatching: { sensitivity, maxEdits }` |
| `customDistanceCalculator` | Removed |
| `hibpCheck: false` | `breachCheck: false` |
| `hibpTimeoutMs` | `breachCheckTimeoutMs` |
| `hibpDebounceMs` | Removed. Pass `signal` to `validate` |
| `errorLimit` | Removed |
| `maxLength` default 100000 | Default 1024 |
| Breach check on trimmed and original input | Breach check on `normalize(password)` only |
| `lengthValidator`, `blocklistValidator` | `createValidator({ ..., breachCheck: false }).check(password)` |
| `hibpValidator(password)` | `hibp()(password, { signal })` |
| Default export, `dist/*` imports | Named root imports only |

## Decisions to confirm

1. **No default export.** The draft pull request for v6 keeps it.
2. **No `errorLimit`.** Replaced by skipping the breach check after a local rejection.
3. **Fuzzy matching off by default.** v5 has it on.
4. **Three-character minimum for forbidden terms.** Shorter terms reject a large share of all passwords.
